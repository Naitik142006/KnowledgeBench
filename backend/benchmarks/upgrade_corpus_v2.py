"""Safely upgrades isolated benchmarks/bench_corpus.db with:
1. New OKF provenance columns (matching Alembic 008_okf_provenance)
2. Backfilled chunk-level provenance IDs for all 50 concepts & 50 intra-doc relations
3. Idempotent cross-document concept linking via app.services.okf.linker

Prints every single cross-document link created so precision can be audited directly.
Does NOT touch developer knowledgebench.db or alter any chunk/query/ground-truth data.
"""
from __future__ import annotations

import asyncio
import json
import os
import sqlite3
import sys
import uuid
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

BASE = Path(__file__).resolve().parent
DB_PATH = BASE / "bench_corpus.db"
MANIFEST_PATH = BASE / "corpus_manifest.json"
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{DB_PATH.as_posix()}"

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import settings
from app.db.models.library import Document, DocumentChunk
from app.db.models.okf import OKFConcept, OKFRelation
from app.services.okf.linker import CROSS_DOC_LINK_PREFIX, link_cross_document_concepts
from app.services.okf.provenance import backfill_chunk_provenance_for_document


def ensure_columns() -> None:
    conn = sqlite3.connect(str(DB_PATH))
    cur = conn.cursor()

    c_cols = {row[1] for row in cur.execute("PRAGMA table_info(okf_concepts)").fetchall()}
    if "source_chunk_ids" not in c_cols:
        cur.execute("ALTER TABLE okf_concepts ADD COLUMN source_chunk_ids JSON NOT NULL DEFAULT '[]'")
        print("Added okf_concepts.source_chunk_ids")

    r_cols = {row[1] for row in cur.execute("PRAGMA table_info(okf_relations)").fetchall()}
    if "source_document_id" not in r_cols:
        cur.execute("ALTER TABLE okf_relations ADD COLUMN source_document_id CHAR(32)")
        print("Added okf_relations.source_document_id")
    if "target_document_id" not in r_cols:
        cur.execute("ALTER TABLE okf_relations ADD COLUMN target_document_id CHAR(32)")
        print("Added okf_relations.target_document_id")
    if "evidence_chunk_ids" not in r_cols:
        cur.execute("ALTER TABLE okf_relations ADD COLUMN evidence_chunk_ids JSON NOT NULL DEFAULT '[]'")
        print("Added okf_relations.evidence_chunk_ids")

    conn.commit()
    conn.close()


async def main() -> None:
    ensure_columns()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    user_id = uuid.UUID(manifest["user_id"])
    doc_titles = {uuid.UUID(p["document_id"]): p["arxiv_id"] for p in manifest["papers"]}

    engine = create_async_engine(os.environ["DATABASE_URL"], future=True)
    Session = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)

    async with Session() as db:
        doc_ids = list((await db.execute(select(Document.id).where(Document.owner_id == user_id))).scalars().all())
        totals = {
            "concepts_grounded": 0,
            "concepts_ungrounded": 0,
            "relations_grounded": 0,
            "relations_ungrounded": 0,
        }

        for did in doc_ids:
            chunks = list((await db.execute(select(DocumentChunk).where(DocumentChunk.document_id == did))).scalars().all())
            concepts = list((await db.execute(select(OKFConcept).where(OKFConcept.document_id == did))).scalars().all())
            cids = [c.id for c in concepts]
            rels = []
            if cids:
                rels = list(
                    (
                        await db.execute(
                            select(OKFRelation).where(
                                OKFRelation.source_concept_id.in_(cids)
                                & OKFRelation.target_concept_id.in_(cids)
                                & ~OKFRelation.evidence_reference.like(f"{CROSS_DOC_LINK_PREFIX}%")
                            )
                        )
                    ).scalars().all()
                )
            stats = await backfill_chunk_provenance_for_document(
                document_id=did,
                chunks=chunks,
                concepts=concepts,
                relations=rels,
                max_chunks=settings.okf_provenance_max_chunks,
                min_score=settings.okf_provenance_min_score,
            )
            for k, v in stats.items():
                totals[k] += v
            print(f"  Backfilled {doc_titles.get(did, did)}: {stats}")

        await db.commit()
        print("Provenance backfill totals:", json.dumps(totals, indent=2))

        link_stats = await link_cross_document_concepts(doc_ids, db)
        print("Cross-document link stats:", json.dumps(link_stats, indent=2))

        cross_rels = list(
            (
                await db.execute(
                    select(OKFRelation).where(OKFRelation.evidence_reference.like(f"{CROSS_DOC_LINK_PREFIX}%"))
                )
            ).scalars().all()
        )
        print(f"\n=== ALL {len(cross_rels)} CROSS-DOCUMENT LINKS ===")
        for r in cross_rels:
            src_aid = doc_titles.get(r.source_document_id, str(r.source_document_id))
            tgt_aid = doc_titles.get(r.target_document_id, str(r.target_document_id))
            print(
                f"  [{r.relation_type:10s}] w={r.weight:.3f} | {src_aid}:{r.source_identifier} "
                f"<-> {tgt_aid}:{r.target_identifier} | chunks={len(r.evidence_chunk_ids or [])}"
            )

    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
