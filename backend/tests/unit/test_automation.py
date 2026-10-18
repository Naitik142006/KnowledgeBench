import pytest
from datetime import datetime, timezone
from app.services.automation.content_hasher import compute_content_hash, is_content_changed
from app.services.automation.regression_detector import detect_score_regression
from app.services.automation.orchestrator import compute_next_run

def test_compute_content_hash_consistency():
    text1 = "KnowledgeBench is an AI research evaluation platform."
    text2 = "KnowledgeBench   is an AI research   evaluation platform." # different spaces
    h1 = compute_content_hash(text1)
    h2 = compute_content_hash(text2)
    assert len(h1) == 64
    assert h1 == h2, "Whitespace normalization must produce identical SHA-256 hashes"

def test_is_content_changed():
    initial_text = "Transformer architectures have self-attention mechanisms."
    h = compute_content_hash(initial_text)

    # Identical content should not be marked changed
    assert not is_content_changed(h, initial_text)

    # Modified content should be marked changed
    changed_text = "State space models replace self-attention mechanisms."
    assert is_content_changed(h, changed_text)

    # Missing existing hash should always indicate changed / new
    assert is_content_changed(None, initial_text)

def test_detect_score_regression():
    # 1. No regression when score improves or drops minimally
    is_reg, sev, desc, delta = detect_score_regression(previous_score=85.0, current_score=87.0)
    assert not is_reg
    assert delta == 2.0

    is_reg, sev, desc, delta = detect_score_regression(previous_score=85.0, current_score=83.0) # -2.0% (below 5% threshold)
    assert not is_reg

    # 2. Medium regression (-7%)
    is_reg, sev, desc, delta = detect_score_regression(previous_score=90.0, current_score=83.0)
    assert is_reg
    assert sev == "medium"
    assert delta == -7.0

    # 3. High regression (-12%)
    is_reg, sev, desc, delta = detect_score_regression(previous_score=90.0, current_score=78.0)
    assert is_reg
    assert sev == "high"

    # 4. Critical regression (-20%)
    is_reg, sev, desc, delta = detect_score_regression(previous_score=90.0, current_score=70.0)
    assert is_reg
    assert sev == "critical"

def test_compute_next_run():
    now = datetime.now(timezone.utc)
    hourly = compute_next_run("hourly")
    daily = compute_next_run("daily")
    weekly = compute_next_run("weekly")

    assert hourly > now
    assert daily > hourly
    assert weekly > daily
