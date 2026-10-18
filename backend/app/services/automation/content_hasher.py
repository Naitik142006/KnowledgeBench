import hashlib
from typing import Optional

def compute_content_hash(text: str) -> str:
    """
    Computes a canonical SHA-256 hash of text content.
    Whitespace is normalized to ensure formatting differences don't trigger false updates.
    """
    if not text:
        return hashlib.sha256(b"").hexdigest()
    cleaned = " ".join(text.split())
    return hashlib.sha256(cleaned.encode("utf-8")).hexdigest()

def is_content_changed(existing_hash: Optional[str], new_text: str) -> bool:
    """
    Returns True if content has changed or if no existing hash is present.
    """
    if not existing_hash:
        return True
    return existing_hash != compute_content_hash(new_text)
