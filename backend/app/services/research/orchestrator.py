import asyncio
import uuid
from typing import Sequence
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import logger
from app.db.models.user import Workspace, User
from app.db.models.research import ResearchRequest, Source, SourceContent, Chunk
from app.services.connectors.brave import WebSearchConnector
from app.services.connectors.arxiv import ArxivConnector
from app.services.connectors.wikimedia import WikimediaConnector
from app.services.connectors.base import SourceDocument
from app.services.ingestion.normalizer import deduplicate_sources
from app.services.rag.chunker import chunk_text
from app.services.rag.embedder import embed_texts, embed_query
from app.services.rag.retriever import hybrid_search
from app.services.rag.generator import generate_rag_answer
from app.schemas.research import RAGAnswer

# Connectors registry
CONNECTORS = {
    "web": WebSearchConnector(),
    "brave": WebSearchConnector(),
    "arxiv": ArxivConnector(),
    "wikimedia": WikimediaConnector(),
    "wikipedia": WikimediaConnector(),
}

async def get_or_create_default_workspace(db: AsyncSession) -> uuid.UUID:
    # Ensure at least one default workspace exists for research runs
    stmt = select(Workspace).limit(1)
    res = await db.execute(stmt)
    ws = res.scalar_one_or_none()
    if ws:
        return ws.id

    # Create default user and workspace if database is fresh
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
    source_names: Sequence[str],
    db: AsyncSession,
    request_id: uuid.UUID | None = None,
) -> tuple[ResearchRequest, RAGAnswer, list[Source]]:
    workspace_id = await get_or_create_default_workspace(db)

    # 1. Create or retrieve ResearchRequest
    if not request_id:
        req = ResearchRequest(
            workspace_id=workspace_id,
            question=question,
            status="running",
        )
        db.add(req)
        await db.flush()
    else:
        req_res = await db.execute(select(ResearchRequest).where(ResearchRequest.id == request_id))
        req = req_res.scalar_one()
        req.status = "running"
        await db.flush()

    # 2. Concurrently query all selected connectors
    active_connectors = [CONNECTORS[s.lower()] for s in source_names if s.lower() in CONNECTORS]
    if not active_connectors:
        active_connectors = [CONNECTORS["web"], CONNECTORS["arxiv"], CONNECTORS["wikimedia"]]

    fetch_tasks = [conn.search(question, max_results=5) for conn in active_connectors]
    connector_outputs = await asyncio.gather(*fetch_tasks, return_exceptions=True)

    all_docs: list[SourceDocument] = []
    for out in connector_outputs:
        if isinstance(out, list):
            all_docs.extend(out)
        elif isinstance(out, Exception):
            logger.warning("connector_task_failed", error=str(out))

    # 3. Deduplicate and clean sources
    unique_docs = deduplicate_sources(all_docs)
    logger.info("sources_retrieved_and_deduplicated", count=len(unique_docs))

    # 4. Persist Source & SourceContent records to PostgreSQL
    db_sources: list[Source] = []
    source_map: dict[str, Source] = {}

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

    await db.flush()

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
        # Generate real embeddings for all chunks
        embeddings = await embed_texts(texts_to_embed)
        for chunk_rec, emb in zip(chunk_records, embeddings):
            chunk_rec.embedding = emb
            db.add(chunk_rec)

        await db.flush()

    # 6. Hybrid retrieval (Semantic vector search + Full-text lexical search)
    query_emb = await embed_query(question)
    retrieved_chunks = await hybrid_search(
        query=question,
        query_embedding=query_emb,
        research_request_id=req.id,
        db=db,
        top_k=8,
    )

    # 7. Generate RAG answer using Groq LLM
    rag_answer = await generate_rag_answer(
        question=question,
        chunks=retrieved_chunks,
        sources_map=source_map,
    )

    req.status = "completed"
    await db.commit()

    return req, rag_answer, db_sources
