import random
import re
import uuid
from typing import List, Literal, Optional, Tuple
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_db
from app.db.models.user import User, Workspace
from app.db.models.library import Collection, CollectionDocument, Document
from app.db.models.okf import OKFConcept, OKFRelation
from app.db.models.research import ResearchSession, ResearchMessage
from app.services.connectors.arxiv import ArxivConnector
from app.services.research.service import execute_unified_research
from app.core.auth import get_current_user_and_workspace, get_optional_user_and_workspace

router = APIRouter(prefix="/research", tags=["Research"])


class SuggestionItem(BaseModel):
    question: str
    tag: str
    source: Literal["library", "trending_arxiv"]
    arxiv_id: Optional[str] = None
    paper_title: Optional[str] = None
    published_at: Optional[str] = None


class SuggestionsResponse(BaseModel):
    mode: Literal["library", "trending", "unavailable"]
    has_library_suggestions: bool = False
    items: List[SuggestionItem] = []


def _truncate_words(text: str, max_len: int = 88) -> str:
    clean = re.sub(r"\s+", " ", (text or "")).strip()
    if len(clean) <= max_len:
        return clean
    cut = clean[: max_len - 1].rsplit(" ", 1)[0].rstrip(" ,;:-")
    return (cut or clean[: max_len - 1]) + "…"


def _format_relation_phrase(relation_type: str) -> str:
    """Base-form verb phrase safe after 'How does X ... Y?'."""
    mapping = {
        "depends_on": "depend on",
        "supports": "support",
        "contradicts": "contradict",
        "extends": "extend",
        "improves": "improve",
        "uses": "use",
        "applies_to": "apply to",
        "evaluates": "evaluate",
        "compares_with": "compare with",
    }
    return mapping.get((relation_type or "").lower(), "relate to")


async def _build_library_suggestions(
    db: AsyncSession,
    user_id: uuid.UUID,
    collection_id: Optional[uuid.UUID],
) -> list[SuggestionItem]:
    if collection_id is not None:
        col = (
            await db.execute(
                select(Collection).where(Collection.id == collection_id, Collection.user_id == user_id)
            )
        ).scalar_one_or_none()
        if not col:
            raise HTTPException(status_code=404, detail="Collection not found")
        doc_stmt = (
            select(Document)
            .join(CollectionDocument, CollectionDocument.document_id == Document.id)
            .where(
                CollectionDocument.collection_id == collection_id,
                Document.owner_id == user_id,
                Document.processing_status == "ready",
            )
            .order_by(Document.created_at.desc())
            .limit(20)
        )
    else:
        doc_stmt = (
            select(Document)
            .where(Document.owner_id == user_id, Document.processing_status == "ready")
            .order_by(Document.created_at.desc())
            .limit(20)
        )

    docs = (await db.execute(doc_stmt)).scalars().all()
    if not docs:
        return []

    doc_ids = [d.id for d in docs]
    concepts = (
        await db.execute(
            select(OKFConcept)
            .where(OKFConcept.document_id.in_(doc_ids))
            .order_by(OKFConcept.created_at.desc())
            .limit(40)
        )
    ).scalars().all()

    concept_by_id = {c.id: c for c in concepts}
    candidates: list[SuggestionItem] = []
    seen_questions: set[str] = set()

    def _add(item: SuggestionItem) -> None:
        key = item.question.lower().strip()
        if key not in seen_questions:
            seen_questions.add(key)
            candidates.append(item)

    # 1. Cross-concept relationship questions strictly inside user's allowed concepts
    if concept_by_id:
        concept_ids = list(concept_by_id.keys())
        relations = (
            await db.execute(
                select(OKFRelation)
                .where(
                    OKFRelation.source_concept_id.in_(concept_ids),
                    OKFRelation.target_concept_id.in_(concept_ids),
                    OKFRelation.validation_status != "rejected",
                )
                .limit(30)
            )
        ).scalars().all()

        # Prioritize validated relations first
        relations.sort(key=lambda r: (0 if r.validation_status == "validated" else 1))
        for rel in relations:
            src = concept_by_id.get(rel.source_concept_id)
            tgt = concept_by_id.get(rel.target_concept_id)
            if not src or not tgt or src.id == tgt.id:
                continue
            phrase = _format_relation_phrase(rel.relation_type)
            _add(
                SuggestionItem(
                    question=f"How does {src.title} {phrase} {tgt.title} according to your papers?",
                    tag="Connected Concepts",
                    source="library",
                )
            )

    # 2. Concept deep-dive questions
    for idx, c in enumerate(concepts):
        if idx % 2 == 0:
            q = f"What key findings and evidence do your papers report about {c.title}?"
        else:
            q = f"What are the main limitations or trade-offs of {c.title}?"
        label = (c.concept_type or "Concept").replace("_", " ").title()
        _add(SuggestionItem(question=q, tag=label, source="library"))

    # 3. Document-level summary questions
    for doc in docs:
        short_title = _truncate_words(doc.title, 74)
        _add(
            SuggestionItem(
                question=f'What are the main contributions and methodology in "{short_title}"?',
                tag="Your Paper",
                source="library",
                paper_title=doc.title,
            )
        )

    return candidates


def _build_trending_suggestions(recent_docs: list) -> list[SuggestionItem]:
    templates = [
        'What are the key ideas and findings in "{title}"?',
        'How does "{title}" advance recent research?',
        'Summarize the methodology and limitations of "{title}".',
        'What core problem does "{title}" address?',
    ]
    items: list[SuggestionItem] = []
    seen_titles: set[str] = set()
    for idx, doc in enumerate(recent_docs):
        raw_title = re.sub(r"\s+", " ", (doc.title or "")).strip()
        if not raw_title or raw_title.lower() in seen_titles:
            continue
        seen_titles.add(raw_title.lower())
        short_title = _truncate_words(raw_title, 82)
        tpl = templates[idx % len(templates)]
        pub_iso = doc.published_at.isoformat() if doc.published_at else None
        if doc.published_at:
            tag = f"arXiv · {doc.published_at.strftime('%b %Y')}"
        else:
            tag = "Trending · arXiv"
        arxiv_id = (doc.metadata or {}).get("arxiv_id") if isinstance(doc.metadata, dict) else None
        items.append(
            SuggestionItem(
                question=tpl.format(title=short_title),
                tag=tag,
                source="trending_arxiv",
                arxiv_id=arxiv_id,
                paper_title=raw_title,
                published_at=pub_iso,
            )
        )
    return items


@router.get("/suggestions", response_model=SuggestionsResponse)
async def get_research_suggestions(
    collection_id: Optional[uuid.UUID] = Query(default=None),
    mode: Literal["auto", "library", "trending"] = Query(default="auto"),
    refresh: bool = Query(default=False),
    db: AsyncSession = Depends(get_db),
    user_ws: Optional[Tuple[User, Workspace]] = Depends(get_optional_user_and_workspace),
):
    """
    Returns dynamic suggested research questions.
    - Unauthenticated users receive only public trending arXiv topics (never private library data).
    - Authenticated users default to questions grounded in their own library/collection
      and can switch to live trending arXiv topics.
    """
    library_items: list[SuggestionItem] = []
    if user_ws is not None:
        library_items = await _build_library_suggestions(
            db=db,
            user_id=user_ws[0].id,
            collection_id=collection_id,
        )

    has_library = len(library_items) > 0

    if mode == "library" or (mode == "auto" and has_library):
        pool = list(library_items)
        if refresh and len(pool) > 1:
            random.shuffle(pool)
        elif not refresh and len(pool) > 4:
            # Ensure a diverse mix across tags (connected concepts, paper summary, concept deep-dives)
            picked: list[SuggestionItem] = []
            seen_tags: set[str] = set()
            for tag_pref in ("Connected Concepts", "Your Paper"):
                match = next((it for it in pool if it.tag == tag_pref and it not in picked), None)
                if match:
                    picked.append(match)
                    seen_tags.add(match.tag)
            for it in pool:
                if len(picked) >= 4:
                    break
                if it not in picked and it.tag not in seen_tags:
                    picked.append(it)
                    seen_tags.add(it.tag)
            for it in pool:
                if len(picked) >= 4:
                    break
                if it not in picked:
                    picked.append(it)
            pool = picked
        return SuggestionsResponse(
            mode="library",
            has_library_suggestions=has_library,
            items=pool[:4],
        )

    recent_docs = await ArxivConnector().fetch_recent(max_results=16)
    trending_pool = _build_trending_suggestions(recent_docs)
    if not trending_pool:
        return SuggestionsResponse(
            mode="unavailable",
            has_library_suggestions=has_library,
            items=[],
        )

    if refresh and len(trending_pool) > 1:
        random.shuffle(trending_pool)

    return SuggestionsResponse(
        mode="trending",
        has_library_suggestions=has_library,
        items=trending_pool[:4],
    )


class ResearchAskRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=4000)
    collection_id: Optional[uuid.UUID] = None
    session_id: Optional[uuid.UUID] = None
    enable_web_discovery: bool = False


class CitationItem(BaseModel):
    number: int
    document_id: Optional[str] = None
    document_title: str
    authors: str = ""
    page_number: int = 1
    passage: str


class KnowledgeEnrichmentInfo(BaseModel):
    is_enriched: bool = False
    activated_concepts: List[dict] = []
    relations: List[dict] = []


class DiagnosticsInfo(BaseModel):
    chunks_retrieved: int = 0
    okf_expanded_chunks: int = 0
    retrieval_mode: str = "sqlite_hybrid_rrf"
    retrieval_latency_ms: float = 0.0
    synthesis_latency_ms: float = 0.0
    total_latency_ms: float = 0.0
    total_tokens: int = 0
    web_fallback_used: bool = False


class ResearchAskResponse(BaseModel):
    session_id: uuid.UUID
    message_id: uuid.UUID
    answer: str
    citations: List[CitationItem] = []
    conversation_summary: Optional[str] = None
    knowledge_enrichment: KnowledgeEnrichmentInfo = KnowledgeEnrichmentInfo()
    diagnostics: DiagnosticsInfo = DiagnosticsInfo()


@router.post("/ask", response_model=ResearchAskResponse)
async def ask_research(
    payload: ResearchAskRequest,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    if not payload.question or not payload.question.strip():
        raise HTTPException(status_code=400, detail="Research question cannot be empty.")

    user_id = user_ws[0].id

    # Verify ownership of optional collection_id and session_id
    if payload.collection_id:
        col = (
            await db.execute(
                select(Collection).where(Collection.id == payload.collection_id, Collection.user_id == user_id)
            )
        ).scalar_one_or_none()
        if not col:
            raise HTTPException(status_code=404, detail="Collection not found")

    if payload.session_id:
        sess = (
            await db.execute(
                select(ResearchSession).where(
                    ResearchSession.id == payload.session_id,
                    ResearchSession.user_id == user_id,
                )
            )
        ).scalar_one_or_none()
        if not sess:
            raise HTTPException(status_code=404, detail="Research session not found")

    try:
        result = await execute_unified_research(
            question=payload.question.strip(),
            user_id=user_id,
            collection_id=payload.collection_id,
            session_id=payload.session_id,
            enable_web_discovery=payload.enable_web_discovery,
            db=db,
        )
        return ResearchAskResponse(**result)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Research query failed: {e}")


@router.get("/sessions")
async def list_research_sessions(
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = (
        select(ResearchSession)
        .where(ResearchSession.user_id == user_id)
        .order_by(ResearchSession.updated_at.desc())
    )
    sessions = (await db.execute(stmt)).scalars().all()
    output = []
    for s in sessions:
        last_msg = (
            await db.execute(
                select(ResearchMessage)
                .where(ResearchMessage.session_id == s.id, ResearchMessage.role == "assistant")
                .order_by(ResearchMessage.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()

        output.append({
            "id": str(s.id),
            "title": s.title,
            "collection_id": str(s.collection_id) if s.collection_id else None,
            "created_at": s.created_at.isoformat(),
            "updated_at": s.updated_at.isoformat(),
            "answer_preview": last_msg.content[:160] + "..." if last_msg else "",
            "citations_count": len(last_msg.citations) if last_msg and last_msg.citations else 0,
            "has_summary": bool(s.conversation_summary),
        })
    return output


@router.get("/sessions/{session_id}")
async def get_research_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = select(ResearchSession).where(ResearchSession.id == session_id, ResearchSession.user_id == user_id)
    session = (await db.execute(stmt)).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Research session not found")

    msg_stmt = (
        select(ResearchMessage)
        .where(ResearchMessage.session_id == session_id)
        .order_by(ResearchMessage.created_at.asc())
    )
    messages = (await db.execute(msg_stmt)).scalars().all()

    return {
        "id": str(session.id),
        "title": session.title,
        "collection_id": str(session.collection_id) if session.collection_id else None,
        "conversation_summary": session.conversation_summary,
        "created_at": session.created_at.isoformat(),
        "messages": [
            {
                "id": str(m.id),
                "role": m.role,
                "content": m.content,
                "citations": m.citations,
                "retrieval_metadata": m.retrieval_metadata,
                "created_at": m.created_at.isoformat(),
            }
            for m in messages
        ],
    }


@router.delete("/sessions/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_research_session(
    session_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = select(ResearchSession).where(ResearchSession.id == session_id, ResearchSession.user_id == user_id)
    session = (await db.execute(stmt)).scalar_one_or_none()
    if not session:
        raise HTTPException(status_code=404, detail="Research session not found")
    await db.delete(session)
    await db.commit()


@router.get("/history")
async def get_history_backward_compatible(
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    return await list_research_sessions(db=db, user_ws=user_ws)
