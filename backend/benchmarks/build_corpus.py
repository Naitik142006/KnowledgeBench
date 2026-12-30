"""Builds an isolated, reproducible 6-paper benchmark corpus (bench_corpus.db)
with full PDF extraction, FastEmbed embeddings, and full OKF concept/relation extraction + validation.

Does NOT touch the developer's knowledgebench.db.
"""
import asyncio
import hashlib
import json
import os
import sys
import time
import uuid

BENCH_DIR = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.dirname(BENCH_DIR)
sys.path.insert(0, BACKEND_DIR)
os.chdir(BACKEND_DIR)

from dotenv import load_dotenv
load_dotenv(os.path.join(BACKEND_DIR, ".env"))

CORPUS_DB = os.path.join(BENCH_DIR, "bench_corpus.db")
CORPUS_UPLOADS = os.path.join(BENCH_DIR, "_corpus_uploads")
CORPUS_BUNDLES = os.path.join(BENCH_DIR, "_corpus_okf_bundles")
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{CORPUS_DB.replace(os.sep, '/')}"
os.environ["UPLOAD_STORAGE_DIR"] = CORPUS_UPLOADS
os.environ["OKF_BUNDLES_DIR"] = CORPUS_BUNDLES
os.makedirs(CORPUS_UPLOADS, exist_ok=True)
os.makedirs(CORPUS_BUNDLES, exist_ok=True)

from app.core.config import get_settings
get_settings.cache_clear()

from sqlalchemy import func, select
from app.core.auth import get_password_hash
from app.db.database import AsyncSessionLocal, engine, init_db
from app.db.models.library import Document, DocumentChunk
from app.db.models.okf import OKFBundle, OKFConcept, OKFRelation
from app.db.models.user import User, Workspace
from app.services.connectors.arxiv import ArxivConnector
from app.services.ingestion.extractor import extract_document_pages
from app.services.okf.extractor import extract_okf_bundle, generate_concept_markdown
from app.services.okf.validator import validate_okf_bundle
from app.services.rag.chunker import chunk_document_pages
from app.services.rag.embedder import embed_texts

PAPERS = [
    ("world_models", "2603.04715v1", "Probabilistic Dreaming for World Models"),
    ("world_models", "2610.03713v2", "What Should World Models Forget? Stratified Retention for Continual Adaptation"),
    ("rag", "2401.15391v1", "MultiHop-RAG: Benchmarking Retrieval-Augmented Generation for Multi-Hop Queries"),
    ("rag", "2504.13684v1", "Intelligent Interaction Strategies for Context-Aware Cognitive Augmentation"),
    ("ai_agents", "2510.09567v1", 'Safe, Untrusted, "Proof-Carrying" AI Agents: toward the agentic lakehouse'),
    ("ai_agents", "2511.02841v2", "AI Agents with Decentralized Identifiers and Verifiable Credentials"),
]


async def main():
    if os.path.exists(CORPUS_DB):
        os.remove(CORPUS_DB)
    await init_db()

    conn = ArxivConnector()
    manifest = {
        "papers": [],
        "okf_stats": {
            "total_concepts_extracted": 0,
            "total_concepts_kept": 0,
            "total_relations_raw": 0,
            "total_relations_validated": 0,
            "total_relations_weak_evidence": 0,
            "total_relations_unvalidated": 0,
            "total_relations_dropped": 0,
            "extraction_errors": [],
            "validation_warnings_count": 0,
        },
        "chunks_index": [],
    }

    async with AsyncSessionLocal() as db:
        user = User(email="benchmark@knowledgebench.org", hashed_password=get_password_hash("BenchPass123!"))
        db.add(user)
        await db.flush()
        db.add(Workspace(name="Benchmark Corpus", owner_id=user.id))
        await db.commit()
        user_id = user.id

        for topic, aid, title in PAPERS:
            t0 = time.perf_counter()
            pdf = await conn.download_pdf(aid)
            if not pdf:
                print(f"[ERR] Failed downloading {aid}")
                manifest["okf_stats"]["extraction_errors"].append({"arxiv_id": aid, "stage": "download", "error": "download_pdf returned None"})
                continue

            pages = extract_document_pages(f"{aid}.pdf", pdf)
            raw_chunks = chunk_document_pages(pages, chunk_size=350, overlap=50)
            embs = await embed_texts([c["text"] for c in raw_chunks])
            pdf_hash = hashlib.sha256(pdf).hexdigest()

            doc = Document(
                owner_id=user_id,
                title=title,
                source_type="arxiv",
                source_identifier=f"arxiv:{aid}",
                content_hash=pdf_hash,
                processing_status="ready",
                chunk_count=len(raw_chunks),
            )
            db.add(doc)
            await db.flush()

            chunk_rows = []
            for rc, emb in zip(raw_chunks, embs):
                ch = DocumentChunk(
                    document_id=doc.id,
                    chunk_index=rc["chunk_index"],
                    content=rc["text"],
                    token_count=rc["token_count"],
                    page_number=rc["page_number"],
                    embedding=emb,
                    metadata_info={"arxiv_id": aid, "topic": topic},
                )
                db.add(ch)
                chunk_rows.append(ch)
            await db.commit()
            for ch in chunk_rows:
                await db.refresh(ch)
                manifest["chunks_index"].append({
                    "chunk_id": str(ch.id),
                    "document_id": str(doc.id),
                    "arxiv_id": aid,
                    "topic": topic,
                    "page_number": ch.page_number,
                    "chunk_index": ch.chunk_index,
                    "text": ch.content,
                })

            # Full OKF Extraction + Validation
            full_corpus = "\n\n".join(f"[Page {p['page_number']}]\n{p['text']}" for p in pages)
            raw_concepts_count = 0
            raw_rels_count = 0
            kept_concepts = 0
            p_val = p_weak = p_unval = p_drop = 0
            okf_err = None

            t_okf = time.perf_counter()
            try:
                raw_bundle = await extract_okf_bundle(
                    question=f"Key technical concepts, architectures, methods, results, and limitations in: {title}",
                    corpus_text=full_corpus,
                )
                raw_concepts_count = len(raw_bundle.concepts)
                raw_rels_count = sum(len(c.relations) for c in raw_bundle.concepts)

                report = validate_okf_bundle(raw_bundle, source_corpus=full_corpus)
                manifest["okf_stats"]["validation_warnings_count"] += len(report.warnings)
                kept_concepts = len(report.bundle.concepts)
                kept_rels = sum(len(c.relations) for c in report.bundle.concepts)
                p_drop = max(0, raw_rels_count - kept_rels)

                if report.bundle.concepts:
                    c_embs = await embed_texts([f"{c.title}: {c.description}" for c in report.bundle.concepts])
                    b_db = OKFBundle(name=report.bundle.bundle_name, summary=report.bundle.summary)
                    db.add(b_db)
                    await db.flush()
                    cmap = {}
                    for cs, ce in zip(report.bundle.concepts, c_embs):
                        cdb = OKFConcept(
                            document_id=doc.id,
                            bundle_id=b_db.id,
                            identifier=cs.identifier,
                            title=cs.title,
                            concept_type=cs.concept_type,
                            description=cs.description,
                            markdown_content=generate_concept_markdown(cs),
                            key_facts=cs.key_facts,
                            limitations=cs.limitations,
                            confidence_score=cs.confidence_score,
                            provenance_sources=cs.provenance_source_ids,
                            embedding=ce,
                        )
                        db.add(cdb)
                        await db.flush()
                        cmap[cs.identifier] = cdb.id

                    for cs in report.bundle.concepts:
                        for rs in cs.relations:
                            ek = (rs.source_identifier, rs.target_identifier, rs.relation_type)
                            status = report.relation_statuses.get(ek, "unvalidated")
                            if status == "validated":
                                p_val += 1
                            elif status == "weak_evidence":
                                p_weak += 1
                            else:
                                p_unval += 1
                            db.add(OKFRelation(
                                bundle_id=b_db.id,
                                source_concept_id=cmap.get(rs.source_identifier),
                                target_concept_id=cmap.get(rs.target_identifier),
                                source_identifier=rs.source_identifier,
                                target_identifier=rs.target_identifier,
                                relation_type=rs.relation_type,
                                weight=rs.weight,
                                description=rs.description,
                                evidence_reference=rs.description,
                                validation_status=status,
                            ))
                    await db.commit()
            except Exception as e:
                okf_err = str(e)
                manifest["okf_stats"]["extraction_errors"].append({"arxiv_id": aid, "stage": "okf", "error": okf_err})

            okf_sec = round(time.perf_counter() - t_okf, 2)
            total_sec = round(time.perf_counter() - t0, 2)

            manifest["okf_stats"]["total_concepts_extracted"] += raw_concepts_count
            manifest["okf_stats"]["total_concepts_kept"] += kept_concepts
            manifest["okf_stats"]["total_relations_raw"] += raw_rels_count
            manifest["okf_stats"]["total_relations_validated"] += p_val
            manifest["okf_stats"]["total_relations_weak_evidence"] += p_weak
            manifest["okf_stats"]["total_relations_unvalidated"] += p_unval
            manifest["okf_stats"]["total_relations_dropped"] += p_drop

            manifest["papers"].append({
                "topic": topic,
                "arxiv_id": aid,
                "document_id": str(doc.id),
                "title": title,
                "sha256": pdf_hash,
                "pages": len(pages),
                "chunks": len(raw_chunks),
                "concepts_raw": raw_concepts_count,
                "concepts_kept": kept_concepts,
                "relations_raw": raw_rels_count,
                "relations_validated": p_val,
                "relations_weak_evidence": p_weak,
                "relations_unvalidated": p_unval,
                "relations_dropped": p_drop,
                "okf_extraction_seconds": okf_sec,
                "total_ingest_seconds": total_sec,
                "okf_error": okf_err,
            })
            print(
                f"[OK] {aid} | {len(pages)}p {len(raw_chunks)}c | "
                f"concepts={kept_concepts} | rels={p_val}val/{p_weak}weak/{p_unval}unval/{p_drop}drop | "
                f"okf={okf_sec}s total={total_sec}s"
            )

        manifest["user_id"] = str(user_id)

        # Also snapshot extracted concepts & relations so we can inspect them transparently
        concepts = (await db.execute(select(OKFConcept))).scalars().all()
        rels = (await db.execute(select(OKFRelation))).scalars().all()
        manifest["concepts_snapshot"] = [
            {"document_id": str(c.document_id), "identifier": c.identifier, "title": c.title, "type": c.concept_type}
            for c in concepts
        ]
        manifest["relations_snapshot"] = [
            {"source": r.source_identifier, "target": r.target_identifier, "type": r.relation_type, "status": r.validation_status}
            for r in rels
        ]

    await engine.dispose()

    out_path = os.path.join(BENCH_DIR, "corpus_manifest.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"\nSaved corpus manifest to {out_path}")
    print("OKF STATS:", json.dumps(manifest["okf_stats"], indent=2))


if __name__ == "__main__":
    asyncio.run(main())
