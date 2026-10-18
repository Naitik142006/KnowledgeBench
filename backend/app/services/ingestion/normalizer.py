import re
from urllib.parse import urlparse, urlunparse
from app.services.connectors.base import SourceDocument

def normalize_text(text: str) -> str:
    if not text:
        return ""
    # Strip HTML tags
    cleaned = re.sub(r"<[^>]+>", " ", text)
    # Remove null bytes and unprintable characters
    cleaned = cleaned.replace("\x00", "").replace("\r", " ")
    # Collapse duplicate whitespace
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned

def canonicalize_url(url: str) -> str:
    if not url:
        return ""
    parsed = urlparse(url)
    # Lowercase netloc and strip trailing slash, fragments
    netloc = parsed.netloc.lower()
    path = parsed.path.rstrip("/")
    return urlunparse((parsed.scheme.lower(), netloc, path, "", parsed.query, ""))

def deduplicate_sources(docs: list[SourceDocument]) -> list[SourceDocument]:
    seen_hashes: set[str] = set()
    seen_urls: set[str] = set()
    unique_docs: list[SourceDocument] = []

    for doc in docs:
        norm_content = normalize_text(doc.content)
        if not norm_content or len(norm_content) < 30:
            continue

        c_url = canonicalize_url(doc.url)

        if doc.content_hash in seen_hashes:
            continue
        if c_url and c_url in seen_urls:
            continue

        seen_hashes.add(doc.content_hash)
        if c_url:
            seen_urls.add(c_url)

        # Update document with normalized clean content
        doc.content = norm_content
        doc.snippet = normalize_text(doc.snippet)
        unique_docs.append(doc)

    return unique_docs
