from datetime import datetime, timezone
from app.services.ingestion.normalizer import normalize_text, canonicalize_url, deduplicate_sources
from app.services.connectors.base import SourceDocument

def test_normalize_text():
    html = "<p>This is <b>bold</b> and has   extra \n spaces.</p>"
    clean = normalize_text(html)
    assert clean == "This is bold and has extra spaces."
    assert "<p>" not in clean

def test_canonicalize_url():
    url1 = "https://EN.WIKIPEDIA.ORG/wiki/AI_agents/"
    url2 = "https://en.wikipedia.org/wiki/AI_agents"
    assert canonicalize_url(url1) == canonicalize_url(url2)

def test_deduplicate_sources():
    now = datetime.now(timezone.utc)
    doc1 = SourceDocument(
        source_id="web:https://example.com/page1",
        connector="web",
        title="Page 1",
        url="https://example.com/page1/",
        content="This is identical content that should be deduplicated across duplicate URLs and hashes.",
        snippet="snippet",
        retrieved_at=now,
        content_hash="hash_1",
    )
    doc2 = SourceDocument(
        source_id="web:https://example.com/page1",
        connector="web",
        title="Page 1 Duplicate",
        url="https://example.com/page1",
        content="This is identical content that should be deduplicated across duplicate URLs and hashes.",
        snippet="snippet",
        retrieved_at=now,
        content_hash="hash_1",
    )
    doc3 = SourceDocument(
        source_id="arxiv:2401.0001",
        connector="arxiv",
        title="Unique Paper",
        url="https://arxiv.org/abs/2401.0001",
        content="Completely different unique scientific research paper text for testing.",
        snippet="snippet",
        retrieved_at=now,
        content_hash="hash_2",
    )

    deduped = deduplicate_sources([doc1, doc2, doc3])
    assert len(deduped) == 2
    assert deduped[0].source_id == "web:https://example.com/page1"
    assert deduped[1].source_id == "arxiv:2401.0001"
