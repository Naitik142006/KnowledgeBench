import uuid
from typing import List, Tuple
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.database import get_db
from app.db.models.user import User, Workspace
from app.db.models.library import Collection, CollectionDocument
from app.schemas.library import CollectionCreate, CollectionUpdate, CollectionResponse
from app.core.auth import get_current_user_and_workspace

router = APIRouter(prefix="/collections", tags=["Collections"])


@router.get("", response_model=List[CollectionResponse])
async def list_collections(
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = (
        select(Collection, func.count(CollectionDocument.document_id).label("doc_count"))
        .outerjoin(CollectionDocument, Collection.id == CollectionDocument.collection_id)
        .where(Collection.user_id == user_id)
        .group_by(Collection.id)
        .order_by(Collection.created_at.desc())
    )
    res = await db.execute(stmt)
    collections = []
    for col, count in res.all():
        collections.append(
            CollectionResponse(
                id=col.id,
                name=col.name,
                description=col.description,
                document_count=count or 0,
                created_at=col.created_at,
                updated_at=col.updated_at,
            )
        )
    return collections


@router.post("", response_model=CollectionResponse, status_code=status.HTTP_201_CREATED)
async def create_collection(
    payload: CollectionCreate,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    col = Collection(
        user_id=user_id,
        name=payload.name.strip(),
        description=payload.description.strip() if payload.description else None,
    )
    db.add(col)
    await db.commit()
    await db.refresh(col)
    return CollectionResponse(
        id=col.id,
        name=col.name,
        description=col.description,
        document_count=0,
        created_at=col.created_at,
        updated_at=col.updated_at,
    )


@router.get("/{collection_id}", response_model=CollectionResponse)
async def get_collection(
    collection_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = (
        select(Collection, func.count(CollectionDocument.document_id).label("doc_count"))
        .outerjoin(CollectionDocument, Collection.id == CollectionDocument.collection_id)
        .where(Collection.id == collection_id, Collection.user_id == user_id)
        .group_by(Collection.id)
    )
    res = await db.execute(stmt)
    row = res.first()
    if not row:
        raise HTTPException(status_code=404, detail="Collection not found")
    col, count = row
    return CollectionResponse(
        id=col.id,
        name=col.name,
        description=col.description,
        document_count=count or 0,
        created_at=col.created_at,
        updated_at=col.updated_at,
    )


@router.patch("/{collection_id}", response_model=CollectionResponse)
async def update_collection(
    collection_id: uuid.UUID,
    payload: CollectionUpdate,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = select(Collection).where(Collection.id == collection_id, Collection.user_id == user_id)
    res = await db.execute(stmt)
    col = res.scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")

    if payload.name is not None:
        col.name = payload.name.strip()
    if payload.description is not None:
        col.description = payload.description.strip()

    await db.commit()
    await db.refresh(col)
    doc_count_res = await db.execute(
        select(func.count(CollectionDocument.document_id)).where(CollectionDocument.collection_id == col.id)
    )
    doc_count = doc_count_res.scalar() or 0
    return CollectionResponse(
        id=col.id,
        name=col.name,
        description=col.description,
        document_count=doc_count,
        created_at=col.created_at,
        updated_at=col.updated_at,
    )


@router.delete("/{collection_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_collection(
    collection_id: uuid.UUID,
    db: AsyncSession = Depends(get_db),
    user_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user_id = user_ws[0].id
    stmt = select(Collection).where(Collection.id == collection_id, Collection.user_id == user_id)
    res = await db.execute(stmt)
    col = res.scalar_one_or_none()
    if not col:
        raise HTTPException(status_code=404, detail="Collection not found")
    await db.delete(col)
    await db.commit()
