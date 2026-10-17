# Risk Register

| # | Risk | Likelihood | Impact | Mitigation |
|---|------|-----------|--------|-----------|
| 1 | Brave API key not yet obtained | High | High | Mock adapter ready; feature flag disables live call gracefully |
| 2 | OpenAI costs exceed budget during development | Medium | Medium | Use gpt-4o-mini; enforce MAX_COST_USD_PER_RUN hard check |
| 3 | pgvector not installed in Postgres image | Low | High | Use official `pgvector/pgvector:pg15` Docker image |
| 4 | OKF spec ambiguity | Medium | Medium | Follow official specification; document exact schema and assumptions in `docs/OKF_SPEC_NOTES.md` |
| 5 | Celery + Beat misconfiguration in Windows dev | Medium | Medium | Use Docker for all background workers, or task_always_eager for test execution |
| 6 | arXiv rate limits (3 req/s) | Low | Low | Add 0.5 s delay and retry backoff between requests |
| 7 | Wikimedia content license restrictions | Low | Medium | Store only plain excerpts & summaries; link to original page source |
| 8 | LLM prompt injection via retrieved content | Medium | High | Sanitize retrieved text; use distinct system and user message roles |
