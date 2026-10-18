import uuid
from datetime import datetime, timezone, timedelta
from typing import Optional, Tuple
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.core.config import settings
from app.core.logging import get_logger
from app.db.database import get_db
from app.db.models.user import User, Workspace

logger = get_logger("core.auth")

import bcrypt

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login", auto_error=False)

def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        pw_bytes = plain_password.encode("utf-8")[:72]
        hash_bytes = hashed_password.encode("utf-8")
        return bcrypt.checkpw(pw_bytes, hash_bytes)
    except Exception:
        return False

def get_password_hash(password: str) -> str:
    pw_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(pw_bytes, salt).decode("utf-8")


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    to_encode.update({"exp": expire})
    encoded_jwt = jwt.encode(to_encode, settings.secret_key, algorithm=settings.jwt_algorithm)
    return encoded_jwt

async def get_or_create_demo_user(db: AsyncSession) -> Tuple[User, Workspace]:
    """Ensures a default developer/demo user exists for local dev and 1-click login."""
    stmt = select(User).where(User.email == "naitik@example.com")
    res = await db.execute(stmt)
    user = res.scalar_one_or_none()

    if not user:
        user = User(
            email="naitik@example.com",
            hashed_password=get_password_hash("knowledgebench2024"),
            is_active=True,
        )
        db.add(user)
        await db.flush()

    ws_stmt = select(Workspace).where(Workspace.owner_id == user.id)
    ws_res = await db.execute(ws_stmt)
    workspace = ws_res.scalar_one_or_none()

    if not workspace:
        workspace = Workspace(name="Default Workspace", owner_id=user.id)
        db.add(workspace)
        await db.commit()
        await db.refresh(workspace)
    else:
        await db.commit()

    return user, workspace

async def get_current_user_and_workspace(
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db)
) -> Tuple[User, Workspace]:
    """
    Validates JWT token and resolves the tenant user + active workspace.
    In production: strictly enforces valid token.
    In development: if no token provided, gracefully falls back to default demo user.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if token:
        try:
            payload = jwt.decode(token, settings.secret_key, algorithms=[settings.jwt_algorithm])
            user_id_str: str = payload.get("sub")
            if not user_id_str:
                raise credentials_exception
            user_id = uuid.UUID(user_id_str)
        except (JWTError, ValueError):
            raise credentials_exception

        stmt = select(User).where(User.id == user_id)
        res = await db.execute(stmt)
        user = res.scalar_one_or_none()
        if not user or not user.is_active:
            raise credentials_exception

        # Resolve primary workspace
        ws_stmt = select(Workspace).where(Workspace.owner_id == user.id).order_by(Workspace.created_at)
        ws_res = await db.execute(ws_stmt)
        workspace = ws_res.scalar_one_or_none()
        if not workspace:
            workspace = Workspace(name="Personal Workspace", owner_id=user.id)
            db.add(workspace)
            await db.commit()
            await db.refresh(workspace)

        return user, workspace

    # No token provided
    if settings.environment.lower() == "production":
        raise credentials_exception

    # Development fallback
    return await get_or_create_demo_user(db)
