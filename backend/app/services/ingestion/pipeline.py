import uuid
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import logger
from app.db.models.library import Document, DocumentChunk
from app.db.models.okf import OKFConcept, OKFRelation, OKFBundle
from app.services.ingestion.extractor import extract_document_pages
from app.services.rag.chunker import chunk_document_pages
from app.services.rag.embedder import embed_texts
from app.services.okf.extractor import extract_okf_bundle, generate_concept_markdown
from app.services.okf.validator import validate_okf_bundle
from app.services.okf.provenance import (
    build_concept_grounding_text,
    build_relation_grounding_text,
    resolve_chunk_provenance,
)
from app.services.okf.linker import link_cross_document_concepts
from app.services.okf.git_store import save_and_commit_okf_bundle


async def process_document_ingestion(
    document_id: uuid.UUID,
    file_bytes: bytes,
    filename: str,
    db: AsyncSession,
) -> Document:
    """Processes an uploaded or imported document through extraction, chunking,
    embedding vectorization, full-document OKF knowledge extraction, and validation.
    """
    stmt = select(Document).where(Document.id == document_id)
    res = await db.execute(stmt)
    doc = res.scalar_one_or_none()
    if not doc:
        logger.error(f"document_not_found id={document_id}")
        return None

    try:
        # Step 1: Extract Text & Page Metadata
        doc.processing_status = "extracting_text"
        await db.commit()

        pages_data = extract_document_pages(filename, file_bytes)
        if not pages_data:
            doc.processing_status = "error"
            doc.error_message = "No readable text content found in document."
            await db.commit()
            return doc

        full_corpus = "\n\n".join(
            [f"[Page {p['page_number']}]\n{p['text']}" for p in pages_data]
        )
        if not doc.abstract or doc.abstract == "":
            doc.abstract = pages_data[0]["text"][:600].strip()

        # Step 2: Semantic Chunking
        doc.processing_status = "chunking"
        await db.commit()

        raw_chunks = chunk_document_pages(pages_data, chunk_size=350, overlap=50)
        if not raw_chunks:
            doc.processing_status = "error"
            doc.error_message = "Failed to segment document into valid chunks."
            await db.commit()
            return doc

        # Step 3: Embeddings Vectorization
        doc.processing_status = "indexing_vectors"
        await db.commit()

        chunk_texts = [c["text"] for c in raw_chunks]
        embeddings = await embed_texts(chunk_texts)

        # Idempotent retry guard: clear any chunks from a partial prior attempt before inserting
        await db.execute(delete(DocumentChunk).where(DocumentChunk.document_id == doc.id))

        chunk_objects = []
        for raw_c, emb in zip(raw_chunks, embeddings):
            chunk_obj = DocumentChunk(
                document_id=doc.id,
                chunk_index=raw_c["chunk_index"],
                content=raw_c["text"],
                token_count=raw_c["token_count"],
                page_number=raw_c["page_number"],
                embedding=emb,
                metadata_info={"filename": filename},
            )
            db.add(chunk_obj)
            chunk_objects.append(chunk_obj)

        doc.chunk_count = len(chunk_objects)
        await db.commit()

        # Step 4: Full-Document OKF Extraction + Validation + Concept Embeddings
        doc.processing_status = "extracting_knowledge"
        await db.commit()

        try:
            raw_bundle = await extract_okf_bundle(
                question=f"Key technical concepts, architectures, methods, results, and limitations in: {doc.title}",
                sources=[],
                corpus_text=full_corpus,
            )

            report = validate_okf_bundle(raw_bundle, source_corpus=full_corpus)
            if report.warnings:
                logger.info(f"okf_validation_warnings doc_id={doc.id} count={len(report.warnings)}")
            if report.errors:
                logger.warning(f"okf_validation_errors doc_id={doc.id} errors={report.errors}")

            okf_bundle_result = report.bundle
            if not okf_bundle_result.concepts:
                logger.info(f"okf_extraction_empty doc_id={doc.id}")
            else:
                # Precompute concept embeddings for semantic OKF matching (Step 5)
                concept_texts = [f"{c.title}: {c.description}" for c in okf_bundle_result.concepts]
                try:
                    concept_embeddings = await embed_texts(concept_texts)
                except Exception as emb_err:
                    logger.warning(f"concept_embedding_failed doc_id={doc.id} error={emb_err}")
                    concept_embeddings = [None] * len(okf_bundle_result.concepts)

                # Replace prior concepts for this document only now that new extraction succeeded
                await db.execute(delete(OKFConcept).where(OKFConcept.document_id == doc.id))

                bundle_db = OKFBundle(
                    name=okf_bundle_result.bundle_name,
                    summary=okf_bundle_result.summary,
                )
                db.add(bundle_db)
                await db.flush()

                concept_map = {}
                concept_chunks_map = {}
                concept_emb_map = {}
                for c_schema, c_emb in zip(okf_bundle_result.concepts, concept_embeddings):
                    g_text = build_concept_grounding_text(
                        c_schema.title, c_schema.description, c_schema.key_facts
                    )
                    src_chunk_ids = resolve_chunk_provenance(
                        query_text=g_text,
                        doc_chunks=chunk_objects,
                        query_embedding=c_emb,
                        max_chunks=settings.okf_provenance_max_chunks,
                        min_score=settings.okf_provenance_min_score,
                    )
                    c_db = OKFConcept(
                        document_id=doc.id,
                        bundle_id=bundle_db.id,
                        identifier=c_schema.identifier,
                        title=c_schema.title,
                        concept_type=c_schema.concept_type,
                        description=c_schema.description,
                        markdown_content=generate_concept_markdown(c_schema),
                        key_facts=c_schema.key_facts,
                        limitations=c_schema.limitations,
                        confidence_score=c_schema.confidence_score,
                        provenance_sources=c_schema.provenance_source_ids,
                        source_chunk_ids=src_chunk_ids,
                        embedding=c_emb,
                    )
                    db.add(c_db)
                    await db.flush()
                    concept_map[c_schema.identifier] = c_db.id
                    concept_chunks_map[c_schema.identifier] = src_chunk_ids
                    concept_emb_map[c_schema.identifier] = c_emb

                concept_title_map = {c.identifier: c.title for c in okf_bundle_result.concepts}
                for c_schema in okf_bundle_result.concepts:
                    for r_schema in c_schema.relations:
                        edge_key = (
                            r_schema.source_identifier,
                            r_schema.target_identifier,
                            r_schema.relation_type,
                        )
                        status = report.relation_statuses.get(edge_key, "unvalidated")
                        rel_text = build_relation_grounding_text(
                            concept_title_map.get(r_schema.source_identifier, r_schema.source_identifier),
                            concept_title_map.get(r_schema.target_identifier, r_schema.target_identifier),
                            r_schema.description,
                        )
                        ev_chunk_ids = resolve_chunk_provenance(
                            query_text=rel_text,
                            doc_chunks=chunk_objects,
                            query_embedding=concept_emb_map.get(r_schema.source_identifier),
                            max_chunks=settings.okf_provenance_max_chunks,
                            min_score=settings.okf_provenance_min_score,
                        )
                        if not ev_chunk_ids:
                            ev_chunk_ids = list(
                                dict.fromkeys(
                                    (concept_chunks_map.get(r_schema.source_identifier) or [])
                                    + (concept_chunks_map.get(r_schema.target_identifier) or [])
                                )
                            )[: settings.okf_provenance_max_chunks]

                        rel_db = OKFRelation(
                            bundle_id=bundle_db.id,
                            source_concept_id=concept_map.get(r_schema.source_identifier),
                            target_concept_id=concept_map.get(r_schema.target_identifier),
                            source_identifier=r_schema.source_identifier,
                            target_identifier=r_schema.target_identifier,
                            source_document_id=doc.id,
                            target_document_id=doc.id,
                            evidence_chunk_ids=ev_chunk_ids,
                            relation_type=r_schema.relation_type,
                            weight=r_schema.weight,
                            description=r_schema.description,
                            evidence_reference=r_schema.description,
                            validation_status=status,
                        )
                        db.add(rel_db)

                try:
                    commit_sha = save_and_commit_okf_bundle(str(bundle_db.id), okf_bundle_result)
                    bundle_db.git_commit_sha = commit_sha
                except Exception as git_err:
                    logger.warning(f"git_commit_warning error={git_err}")

                await db.commit()

                # Link equivalent/aligned concepts across this owner's documents (non-fatal)
                try:
                    owner_doc_ids = list(
                        (await db.execute(select(Document.id).where(Document.owner_id == doc.owner_id))).scalars().all()
                    )
                    if len(owner_doc_ids) >= 2:
                        link_stats = await link_cross_document_concepts(owner_doc_ids, db)
                        logger.info(f"okf_cross_doc_linked doc_id={doc.id} stats={link_stats}")
                except Exception as link_err:
                    logger.warning(f"okf_cross_doc_link_warning error={link_err}")
        except Exception as okf_err:
            # OKF failure must NEVER block standard RAG indexing!
            logger.warning(f"okf_extraction_skipped_or_failed error={okf_err}")

        doc.processing_status = "ready"
        doc.error_message = None
        await db.commit()
        logger.info(f"document_ingestion_complete doc_id={doc.id} chunks={doc.chunk_count}")
        return doc

    except Exception as e:
        logger.error(f"document_ingestion_failed doc_id={document_id} error={e}")
        doc.processing_status = "error"
        doc.error_message = str(e)
        await db.commit()
        return doc
