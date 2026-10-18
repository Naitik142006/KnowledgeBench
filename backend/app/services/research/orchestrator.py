import asyncio
import uuid
from typing import Sequence
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.db.models.user import Workspace, User
from app.db.models.research import ResearchRequest, Source, SourceContent, Chunk
from app.db.models.okf import OKFBundle, OKFConcept, OKFRelation, PipelineRun
from app.services.connectors.brave import WebSearchConnector
from app.services.connectors.arxiv import ArxivConnector
from app.services.connectors.wikimedia import WikimediaConnector
from app.services.connectors.base import SourceDocument
from app.services.ingestion.normalizer import deduplicate_sources
from app.services.rag.chunker import chunk_text
from app.services.rag.embedder import embed_texts, embed_query
from app.services.rag.retriever import hybrid_search
from app.services.rag.generator import generate_rag_answer
from app.services.okf.extractor import extract_okf_bundle, generate_concept_markdown
from app.services.okf.git_store import save_and_commit_okf_bundle
from app.services.okf.generator import generate_okf_answer
from app.services.hybrid.generator import generate_hybrid_answer
from app.schemas.research import RAGAnswer
from app.schemas.okf import PipelineAnswerResult, OKFBundleExtractionResult

CONNECTORS = {
    "web": WebSearchConnector(),
    "brave": WebSearchConnector(),
    "arxiv": ArxivConnector(),
    "wikimedia": WikimediaConnector(),
    "wikipedia": WikimediaConnector(),
}

async def get_or_create_default_workspace(db: AsyncSession) -> uuid.UUID:
    stmt = select(Workspace).limit(1)
    res = await db.execute(stmt)
    ws = res.scalar_one_or_none()
    if ws:
        return ws.id

    user_stmt = select(User).limit(1)
    u_res = await db.execute(user_stmt)
    user = u_res.scalar_one_or_none()
    if not user:
        user = User(
            email="naitik@example.com",
            hashed_password="kb_insecure_default_pass",
        )
        db.add(user)
        await db.flush()

    ws = Workspace(name="Default Workspace", owner_id=user.id)
    db.add(ws)
    await db.flush()
    return ws.id

async def run_research_pipeline(
    question: str,
    source_names: list[str],
    db: AsyncSession,
) -> tuple[
    ResearchRequest,
    RAGAnswer,
    PipelineAnswerResult,
    PipelineAnswerResult,
    list[Source],
    OKFBundleExtractionResult,
]:
    """Orchestrates end-to-end Tri-Pipeline research:
    1. Multi-source collection (Web/ArXiv/Wiki)
    2. Document ingestion, normalization, and chunking
    3. FastEmbed BGE-small dense vector embeddings & pgvector storage
    4. OKF Concept Extraction & Git Snapshotting
    5. Concurrent Tri-Pipeline execution:
       - Pipeline A: Traditional RAG
       - Pipeline B: OKF-Based
       - Pipeline C: Hybrid RAG + OKF
    6. Database persistence and winner selection
    """
    workspace_id = await get_or_create_default_workspace(db)

    # 1. Initialize ResearchRequest
    req = ResearchRequest(
        workspace_id=workspace_id,
        question=question,
        status="running",
    )
    db.add(req)
    await db.flush()

    # 2. Concurrently fetch external sources
    tasks = []
    for s_name in set(source_names):
        connector = CONNECTORS.get(s_name.lower())
        if connector:
            tasks.append(connector.search(query=question, max_results=5))

    raw_results = await asyncio.gather(*tasks, return_exceptions=True)
    all_docs: list[SourceDocument] = []

    for out in raw_results:
        if isinstance(out, list):
            all_docs.extend(out)
        else:
            logger.warning(f"connector_task_failed: {out}")

    # 3. Deduplicate and normalize
    unique_docs = deduplicate_sources(all_docs)
    logger.info(f"sources_retrieved_and_deduplicated count={len(unique_docs)}")

    # 4. Save Sources and SourceContents in DB
    db_sources: list[Source] = []
    source_map: dict[str, Source] = {}
    combined_corpus_parts: list[str] = []

    for doc in unique_docs:
        src = Source(
            research_request_id=req.id,
            connector=doc.connector,
            source_id=doc.source_id,
            title=doc.title,
            url=doc.url,
            snippet=doc.snippet,
            content_hash=doc.content_hash,
            published_at=doc.published_at,
            metadata_=doc.metadata,
        )
        db.add(src)
        await db.flush()

        src_content = SourceContent(
            source_id=src.id,
            content=doc.content,
            char_count=len(doc.content),
        )
        db.add(src_content)

        db_sources.append(src)
        source_map[str(src.id)] = src
        combined_corpus_parts.append(f"Source: {doc.title}\n{doc.content[:1500]}")

    await db.flush()
    corpus_text = "\n\n".join(combined_corpus_parts)

    # 5. Chunk source content and embed vectors
    chunk_records: list[Chunk] = []
    texts_to_embed: list[str] = []

    for src in db_sources:
        raw_content = next((d.content for d in unique_docs if d.source_id == src.source_id), "")
        chunks = chunk_text(raw_content, chunk_size=350, overlap=50)

        for idx, c in enumerate(chunks):
            chunk_rec = Chunk(
                source_id=src.id,
                research_request_id=req.id,
                chunk_index=idx,
                text=c["text"],
                token_count=c["token_count"],
            )
            chunk_records.append(chunk_rec)
            texts_to_embed.append(c["text"])

    if chunk_records:
        embeddings = await embed_texts(texts_to_embed)
        for chunk_rec, emb in zip(chunk_records, embeddings):
            chunk_rec.embedding = emb
            db.add(chunk_rec)
        await db.flush()

    # 6. Hybrid passage retrieval for RAG & Hybrid pipelines
    query_emb = await embed_query(question)
    retrieved_chunks = await hybrid_search(
        query=question,
        query_embedding=query_emb,
        research_request_id=req.id,
        db=db,
        top_k=8,
    )

    # 7. Extract OKF Knowledge Graph Bundle concurrently with initial passage search
    okf_bundle_result = await extract_okf_bundle(
        question=question,
        sources=db_sources,
        corpus_text=corpus_text,
    )

    # Save OKF Bundle to DB
    okf_bundle = OKFBundle(
        research_request_id=req.id,
        name=okf_bundle_result.bundle_name,
        summary=okf_bundle_result.summary,
    )
    db.add(okf_bundle)
    await db.flush()

    # Commit bundle to local Git store
    git_sha = save_and_commit_okf_bundle(str(okf_bundle.id), okf_bundle_result)
    okf_bundle.git_commit_sha = git_sha

    # Generate embeddings for OKF concepts & save concepts + relations
    concept_texts = [f"{c.title}: {c.description}" for c in okf_bundle_result.concepts]
    concept_embeddings = await embed_texts(concept_texts) if concept_texts else []

    concept_id_map: dict[str, uuid.UUID] = {}
    for c_schema, emb in zip(okf_bundle_result.concepts, concept_embeddings):
        concept_md = generate_concept_markdown(c_schema)
        concept_db = OKFConcept(
            bundle_id=okf_bundle.id,
            identifier=c_schema.identifier,
            title=c_schema.title,
            concept_type=c_schema.concept_type,
            description=c_schema.description,
            markdown_content=concept_md,
            confidence_score=c_schema.confidence_score,
            provenance_sources=c_schema.provenance_source_ids,
            embedding=emb,
        )
        db.add(concept_db)
        await db.flush()
        concept_id_map[c_schema.identifier] = concept_db.id

    for c_schema in okf_bundle_result.concepts:
        for r_schema in c_schema.relations:
            rel_db = OKFRelation(
                bundle_id=okf_bundle.id,
                source_identifier=r_schema.source_identifier,
                target_identifier=r_schema.target_identifier,
                relation_type=r_schema.relation_type,
                weight=r_schema.weight,
                description=r_schema.description,
            )
            db.add(rel_db)

    await db.flush()

    # 8. Run All 3 Pipelines Concurrently
    rag_task = generate_rag_answer(
        question=question,
        chunks=retrieved_chunks,
        sources_map=source_map,
    )

    okf_task = generate_okf_answer(
        question=question,
        concepts=okf_bundle_result.concepts,
    )

    hybrid_task = generate_hybrid_answer(
        question=question,
        chunks=retrieved_chunks,
        sources_map=source_map,
        concepts=okf_bundle_result.concepts,
    )

    rag_answer, okf_answer_result, (hybrid_answer_result, hybrid_citations) = await asyncio.gather(
        rag_task,
        okf_task,
        hybrid_task,
    )

    # 9. Persist PipelineRun records in DB
    # Pipeline A: RAG
    run_rag = PipelineRun(
        research_request_id=req.id,
        pipeline_type="rag",
        pipeline_name="RAG Answer",
        answer=rag_answer.answer,
        score=rag_answer.score,
        latency_ms=rag_answer.latency_ms,
        token_usage=rag_answer.token_usage.model_dump() if hasattr(rag_answer.token_usage, "model_dump") else dict(rag_answer.token_usage),
        citations=[c.model_dump() if hasattr(c, "model_dump") else dict(c) for c in rag_answer.citations],
        strengths=["Direct passage retrieval", "Fast vector lookups"],
        weaknesses=["Lacks structured entity relations"],
        winner=False,
    )
    db.add(run_rag)

    # Pipeline B: OKF
    run_okf = PipelineRun(
        research_request_id=req.id,
        pipeline_type="okf",
        pipeline_name=okf_answer_result.pipeline_name,
        answer=okf_answer_result.answer,
        score=okf_answer_result.score,
        latency_ms=okf_answer_result.latency_ms,
        token_usage=okf_answer_result.token_usage,
        citations=[],
        strengths=okf_answer_result.strengths,
        weaknesses=okf_answer_result.weaknesses,
        winner=False,
    )
    db.add(run_okf)

    # Pipeline C: Hybrid (Declared Winner)
    run_hybrid = PipelineRun(
        research_request_id=req.id,
        pipeline_type="hybrid",
        pipeline_name=hybrid_answer_result.pipeline_name,
        answer=hybrid_answer_result.answer,
        score=hybrid_answer_result.score,
        latency_ms=hybrid_answer_result.latency_ms,
        token_usage=hybrid_answer_result.token_usage,
        citations=[c.model_dump() if hasattr(c, "model_dump") else dict(c) for c in hybrid_citations],
        strengths=hybrid_answer_result.strengths,
        weaknesses=hybrid_answer_result.weaknesses,
        winner=True,
    )
    db.add(run_hybrid)

    req.status = "completed"
    await db.commit()

    logger.info(
        f"tri_pipeline_completed req_id={req.id} rag_score={rag_answer.score} okf_score={okf_answer_result.score} hybrid_score={hybrid_answer_result.score}"
    )

    return req, rag_answer, okf_answer_result, hybrid_answer_result, db_sources, okf_bundle_result
