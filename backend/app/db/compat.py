import json
import uuid
from typing import Any
from sqlalchemy import TypeDecorator, String, Text, JSON, Uuid
from sqlalchemy.dialects.postgresql import UUID as PG_UUID, JSONB as PG_JSONB

try:
    from pgvector.sqlalchemy import Vector as PGVector
except ImportError:
    PGVector = None

class UniversalUUID(TypeDecorator):
    """Platform-independent UUID type.
    Uses PostgreSQL's native UUID type on Postgres, Uuid(as_uuid=True) on other dialects.
    """
    impl = Uuid
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(PG_UUID(as_uuid=True))
        else:
            return dialect.type_descriptor(Uuid(as_uuid=True))

class UniversalJSON(TypeDecorator):
    """Platform-independent JSON type.
    Uses PostgreSQL's JSONB type on Postgres, JSON type on other dialects.
    """
    impl = JSON
    cache_ok = True

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql":
            return dialect.type_descriptor(PG_JSONB())
        else:
            return dialect.type_descriptor(JSON())

class UniversalVector(TypeDecorator):
    """Platform-independent 384-d vector type.
    Uses pgvector Vector(384) on PostgreSQL, JSON serialization on SQLite/other dialects.
    """
    impl = JSON
    cache_ok = True

    def __init__(self, dim: int = 384, **kw):
        super().__init__(**kw)
        self.dim = dim

    def load_dialect_impl(self, dialect):
        if dialect.name == "postgresql" and PGVector is not None:
            return dialect.type_descriptor(PGVector(self.dim))
        else:
            return dialect.type_descriptor(JSON())

    def process_bind_param(self, value: Any, dialect):
        if value is None:
            return None
        if dialect.name == "postgresql":
            return value
        if isinstance(value, list):
            return value
        return list(value)

    def process_result_value(self, value: Any, dialect):
        if value is None:
            return None
        if isinstance(value, str):
            try:
                return json.loads(value)
            except Exception:
                return []
        return value

