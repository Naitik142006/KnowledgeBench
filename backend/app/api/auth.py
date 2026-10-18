import uuid
from typing import Tuple
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.db.database import get_db
from app.db.models.user import User, Workspace
from app.schemas.auth import (
    UserRegisterRequest,
    UserLoginRequest,
    TokenResponse,
    UserResponse,
    WorkspaceResponse,
)
from app.core.auth import (
    get_password_hash,
    verify_password,
    create_access_token,
    get_or_create_demo_user,
    get_current_user_and_workspace,
)
from app.core.logging import get_logger

logger = get_logger("api.auth")
router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post("/register", response_model=TokenResponse)
async def register(payload: UserRegisterRequest, db: AsyncSession = Depends(get_db)):
    stmt = select(User).where(User.email == payload.email)
    res = await db.execute(stmt)
    if res.scalar_one_or_none():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A user with this email already exists."
        )

    user = User(
        email=payload.email,
        hashed_password=get_password_hash(payload.password),
        is_active=True,
    )
    db.add(user)
    await db.flush()

    workspace = Workspace(
        name=payload.workspace_name or "Personal Workspace",
        owner_id=user.id,
    )
    db.add(workspace)
    await db.commit()
    await db.refresh(user)
    await db.refresh(workspace)

    token = create_access_token(
        data={"sub": str(user.id), "workspace_id": str(workspace.id), "email": user.email}
    )

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
        workspace=WorkspaceResponse.model_validate(workspace),
    )

@router.post("/login", response_model=TokenResponse)
async def login(payload: UserLoginRequest, db: AsyncSession = Depends(get_db)):
    stmt = select(User).where(User.email == payload.email)
    res = await db.execute(stmt)
    user = res.scalar_one_or_none()

    if not user or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Get primary workspace
    ws_stmt = select(Workspace).where(Workspace.owner_id == user.id).order_by(Workspace.created_at)
    ws_res = await db.execute(ws_stmt)
    workspace = ws_res.scalar_one_or_none()
    if not workspace:
        workspace = Workspace(name="Default Workspace", owner_id=user.id)
        db.add(workspace)
        await db.commit()
        await db.refresh(workspace)

    token = create_access_token(
        data={"sub": str(user.id), "workspace_id": str(workspace.id), "email": user.email}
    )

    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
        workspace=WorkspaceResponse.model_validate(workspace),
    )

@router.post("/demo-login", response_model=TokenResponse)
async def demo_login(db: AsyncSession = Depends(get_db)):
    """1-Click login endpoint for recruiters, reviewers, and local testing."""
    user, workspace = await get_or_create_demo_user(db)
    token = create_access_token(
        data={"sub": str(user.id), "workspace_id": str(workspace.id), "email": user.email}
    )
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
        workspace=WorkspaceResponse.model_validate(workspace),
    )

@router.get("/me", response_model=TokenResponse)
async def get_current_user_profile(
    user_and_ws: Tuple[User, Workspace] = Depends(get_current_user_and_workspace),
):
    user, workspace = user_and_ws
    token = create_access_token(
        data={"sub": str(user.id), "workspace_id": str(workspace.id), "email": user.email}
    )
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
        workspace=WorkspaceResponse.model_validate(workspace),
    )
