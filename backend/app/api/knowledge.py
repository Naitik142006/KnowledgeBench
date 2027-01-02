import uuid
from pathlib import Path
from typing import Optional, Tuple
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.database import get_db
from app.db.models.user import User, Workspace
from app.db.models.library import Document, Collection, CollectionDocument
from app.db.models.okf import OKFConcept, OKFRelation, OKFBundle
from app.core.auth import get_current_user_and_workspace

router = APIRouter(prefix="/knowledge", tags=["Knowledge"])


async def _user_document_ids(
    user_id: uuid.UUID,
    db: AsyncSession,
    collection_id: Optional[uuid.UUID] = None,
) -> list[uuid.UUID]:
    doc_query = select(Document.id).where(Document.owner_id == user_id)
    if collection_id:
        col_check = await db.execute(
            select(Collection.id).where(Collection.id == collection_id, Collection.user_id == user_id)
        )
        if not col_check.scalar_one_or_none():
            raise HTTPException(status_code=404, detail="Collection not found")
        doc_query = doc_query.join(CollectionDocument, Document.id == CollectionDocument.document_id).where(
            CollectionDocument.collection_id == collection_id
        )
    return list((await db.execute(doc_query)).scalars().all())


@router.get("/graph")
async def get_knowledge_graph(
    collection_id: Optional[uuid.UUID] = None,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    allowed_doc_ids = await _user_document_ids(user_id, db, collection_id=collection_id)

    if not allowed_doc_ids:
        return {
            "nodes": [],
            "edges": [],
            "total_concepts": 0,
            "total_relations": 0,
            "git_commit_sha": None,
        }

    concepts = (
        await db.execute(select(OKFConcept).where(OKFConcept.document_id.in_(allowed_doc_ids)))
    ).scalars().all()

    doc_titles = {
        row[0]: row[1]
        for row in (
            await db.execute(select(Document.id, Document.title).where(Document.id.in_(allowed_doc_ids)))
        ).all()
    }

    # Key strictly by unique concept UUID so identical concept identifiers across different
    # papers remain distinct nodes and cross-document `same_as` links never collapse into self-loops!
    nodes_by_id = {}
    concept_ids = set()
    bundle_ids = set()
    for c in concepts:
        cid_str = str(c.id)
        concept_ids.add(c.id)
        if c.bundle_id:
            bundle_ids.add(c.bundle_id)
        nodes_by_id[cid_str] = {
            "id": cid_str,
            "identifier": c.identifier,
            "label": c.title,
            "type": c.concept_type,
            "description": c.description,
            "confidence": c.confidence_score,
            "key_facts": c.key_facts[:3] if c.key_facts else [],
            "limitations": c.limitations[:2] if c.limitations else [],
            "document_id": str(c.document_id) if c.document_id else None,
            "document_title": doc_titles.get(c.document_id) if c.document_id else None,
            "source_chunk_ids": list(c.source_chunk_ids or []),
        }

    edges = []
    if concept_ids:
        relations = (
            await db.execute(
                select(OKFRelation).where(
                    OKFRelation.source_concept_id.in_(concept_ids)
                    & OKFRelation.target_concept_id.in_(concept_ids)
                )
            )
        ).scalars().all()
        for r in relations:
            src_cid = str(r.source_concept_id) if r.source_concept_id else ""
            tgt_cid = str(r.target_concept_id) if r.target_concept_id else ""
            if src_cid in nodes_by_id and tgt_cid in nodes_by_id and src_cid != tgt_cid:
                src_doc = str(r.source_document_id) if r.source_document_id else nodes_by_id[src_cid].get("document_id")
                tgt_doc = str(r.target_document_id) if r.target_document_id else nodes_by_id[tgt_cid].get("document_id")
                edges.append({
                    "id": str(r.id),
                    "source": r.source_identifier,
                    "target": r.target_identifier,
                    "source_id": src_cid,
                    "target_id": tgt_cid,
                    "label": r.relation_type.replace("_", " "),
                    "relation_type": r.relation_type,
                    "weight": r.weight,
                    "evidence": r.evidence_reference,
                    "validation_status": r.validation_status,
                    "source_document_id": src_doc,
                    "target_document_id": tgt_doc,
                    "evidence_chunk_ids": list(r.evidence_chunk_ids or []),
                    "is_cross_document": bool(src_doc and tgt_doc and src_doc != tgt_doc),
                })

    commit_sha = None
    if bundle_ids:
        latest_bundle = (
            await db.execute(
                select(OKFBundle)
                .where(OKFBundle.id.in_(bundle_ids))
                .order_by(OKFBundle.created_at.desc())
                .limit(1)
            )
        ).scalar_one_or_none()
        commit_sha = latest_bundle.git_commit_sha if latest_bundle else None

    return {
        "nodes": list(nodes_by_id.values()),
        "edges": edges,
        "total_concepts": len(nodes_by_id),
        "total_relations": len(edges),
        "git_commit_sha": commit_sha,
    }


@router.get("/concepts")
async def list_concepts(
    search: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    allowed_doc_ids = await _user_document_ids(user_id, db)
    if not allowed_doc_ids:
        return []

    query = (
        select(OKFConcept)
        .where(OKFConcept.document_id.in_(allowed_doc_ids))
        .order_by(OKFConcept.created_at.desc())
    )
    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.where(OKFConcept.title.ilike(term) | OKFConcept.description.ilike(term))

    results = (await db.execute(query)).scalars().all()
    return [
        {
            "id": str(c.id),
            "identifier": c.identifier,
            "title": c.title,
            "type": c.concept_type,
            "description": c.description,
            "confidence": c.confidence_score,
            "key_facts": c.key_facts,
            "limitations": c.limitations,
            "created_at": c.created_at.isoformat() if c.created_at else None,
        }
        for c in results
    ]


@router.get("/files")
async def list_okf_files(
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    """Lists generated OKF bundle Markdown & YAML files belonging to the authenticated user."""
    user_id = user_ws[0].id
    allowed_doc_ids = await _user_document_ids(user_id, db)
    if not allowed_doc_ids:
        return {"bundles": []}

    bundle_rows = (
        await db.execute(
            select(OKFConcept.bundle_id)
            .where(OKFConcept.document_id.in_(allowed_doc_ids), OKFConcept.bundle_id.is_not(None))
            .distinct()
        )
    ).scalars().all()
    allowed_bundle_ids = {str(bid) for bid in bundle_rows if bid}
    if not allowed_bundle_ids:
        return {"bundles": []}

    base_dir = Path(getattr(settings, "okf_bundles_dir", "./okf_bundles")).resolve()
    if not base_dir.exists():
        return {"bundles": []}

    bundles = []
    for bundle_id in sorted(allowed_bundle_ids):
        try:
            item = (base_dir / bundle_id).resolve()
            item.relative_to(base_dir)
        except (ValueError, OSError):
            continue
        if not item.is_dir():
            continue

        files = []
        for f in sorted(item.glob("*.md")):
            try:
                f_resolved = f.resolve()
                f_resolved.relative_to(item)
            except (ValueError, OSError):
                continue
            content = f_resolved.read_text(encoding="utf-8", errors="replace")
            files.append({
                "name": f.name,
                "path": f"{bundle_id}/{f.name}",
                "size_bytes": len(content.encode("utf-8")),
                "content_preview": content[:1500],
            })
        bundles.append({
            "bundle_id": bundle_id,
            "file_count": len(files),
            "files": files,
        })
    return {"bundles": bundles}
