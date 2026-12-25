import uuid
from pathlib import Path
from typing import Optional, Protocol
from app.core.config import settings
from app.core.logging import logger


class StorageBackend(Protocol):
    """Storage abstraction so local disk can be swapped for S3/GCS at deployment time."""

    def save_bytes(self, data: bytes, extension: str) -> str: ...
    def read_bytes(self, key: str) -> bytes: ...
    def exists(self, key: str) -> bool: ...
    def delete(self, key: str) -> None: ...


class LocalStorageBackend:
    """Stores uploaded documents under a confined local directory using UUID filenames."""

    def __init__(self, base_dir: str | Path | None = None):
        self.base_dir = Path(base_dir or settings.upload_storage_dir).resolve()
        self.base_dir.mkdir(parents=True, exist_ok=True)

    def _safe_resolve(self, key: str) -> Optional[Path]:
        if not key:
            return None
        try:
            candidate = Path(key)
            resolved = candidate.resolve() if candidate.is_absolute() else (self.base_dir / candidate).resolve()
            resolved.relative_to(self.base_dir)
            return resolved
        except (ValueError, OSError):
            return None

    def save_bytes(self, data: bytes, extension: str) -> str:
        clean_ext = extension.lower() if extension.startswith(".") else f".{extension.lower()}"
        stored_name = f"{uuid.uuid4().hex}{clean_ext}"
        target = (self.base_dir / stored_name).resolve()
        target.relative_to(self.base_dir)
        target.write_bytes(data)
        return str(target)

    def read_bytes(self, key: str) -> bytes:
        resolved = self._safe_resolve(key)
        if not resolved or not resolved.exists():
            raise FileNotFoundError(f"Stored file not found: {key}")
        return resolved.read_bytes()

    def exists(self, key: str) -> bool:
        resolved = self._safe_resolve(key)
        return bool(resolved and resolved.exists())

    def delete(self, key: str) -> None:
        resolved = self._safe_resolve(key)
        if resolved and resolved.exists():
            try:
                resolved.unlink()
            except OSError as e:
                logger.warning(f"storage_delete_failed key={key} error={e}")


def get_storage_backend() -> LocalStorageBackend:
    return LocalStorageBackend()
