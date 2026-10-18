from app.services.rag.chunker import chunk_text, count_tokens

def test_chunker_empty_input():
    assert chunk_text("") == []
    assert chunk_text("   ") == []

def test_chunker_respects_token_budget():
    sample_text = (
        "Artificial intelligence agents are autonomous systems. "
        "They perceive their environment through sensors or tools. "
        "They make decisions using planning algorithms and LLMs. "
        "They take actions to maximize their probability of successfully achieving goals. "
        "Recent advances in 2024 include multi-agent debate and tool use."
    )
    chunks = chunk_text(sample_text, chunk_size=20, overlap=5)
    assert len(chunks) >= 2
    for c in chunks:
        assert c["token_count"] <= 35
        assert len(c["text"]) > 0

def test_token_counter():
    cnt = count_tokens("Hello world this is KnowledgeBench")
    assert cnt > 0
