# KnowledgeBench — Development Log & Architectural Decision Records (ADR)

> **Status:** Pre-Deployment Hardening Complete (Steps 1–8 Local/Code Complete)

---

## Architectural Decision Records

- **ADR-001 — Unified RAG + OKF Enrichment (Abolish 3-Pipeline Competition):** Standard Hybrid RAG always runs as the guaranteed retrieval foundation. OKF enriches context when semantically matching concepts and valid relations exist; otherwise standard RAG proceeds untouched. One LLM call yields one cited answer.
- **ADR-002 — Honest Metrics & No Fabricated Fallbacks:** Removed hardcoded `EvaluationRecord` scores (`94.0 / 90.0 / 100.0 / 2.0`), fake fallback OKF concepts, fake `"verified"` defaults, fake Git SHAs, and static header badges. Unmeasured quality metrics store `NULL`.
- **ADR-003 — Strict Tenant Isolation & Hardened Uploads:** Removed shared `demo@knowledgebench.local` fallback across all private routers. Enforced JWT auth, ownership checks on collections/documents/sessions/OKF data, upload allowlist + size cap + magic bytes + UUID storage paths, prompt-injection delimiters, rate limiting, security headers, and prod `SECRET_KEY` check.
- **ADR-004 — Full-Document OKF Extraction & Validation:** Replaced `corpus_text[:7000]` + `max_tokens=700` with evenly sampled overlapping sections (`max_tokens=2500`), real OKF schema + lexical grounding validator (`services/okf/validator.py`), and precomputed concept embeddings.
- **ADR-005 — Dialect-Aware Hybrid Retrieval (RRF + Reranker) & 1-Hop OKF Expansion:** `services/rag/search.py` runs native `pgvector` + PostgreSQL `tsvector` FTS on Postgres and hybrid cosine + TF/coverage scoring on SQLite, fused with RRF and deduplicated via reranking. `services/okf/enrichment.py` matches concepts semantically and pulls 1-hop supporting chunks from connected papers.
- **ADR-006 — Durable Worker Queue with Local Fallback:** Rebuilt `workers/celery_app.py` + `workers/tasks.py` solely for document ingestion with retries/backoff, routed through `workers/dispatcher.py` (uses Celery when `USE_CELERY_WORKER=true`, falls back to FastAPI `BackgroundTasks` locally).
- **ADR-007 — Real Storage Abstraction:** `services/ingestion/storage.py` encapsulates local UUID-based storage behind a clean `StorageBackend` protocol ready for S3/GCS swap at deployment.

---

## Completed Hardening Roadmap

- **Step 1 — Dead Code Cleanup:** Deleted unmounted APIs (`automation`, `evaluations`), unused models/schemas/services (`research/orchestrator.py`, `rag/generator.py`, `rag/retriever.py`, `common/refiner.py`, `connectors/brave.py`, `connectors/wikimedia.py`, `ingestion/normalizer.py`, old `evaluation/`, old `automation/`, stale `workers/`), dead tests, and unused frontend files (`automation.ts`, `evaluation.ts`, `CircularScore.tsx`).
- **Step 2 — Remove Fake Scores:** Made `EvaluationRecord` scores and `OKFConcept.confidence_score` nullable; defaulted `OKFRelation.validation_status` to `"unvalidated"`; removed fake Git SHAs and fake fallback concepts; fixed `retrieval_latency_ms`; migrated local SQLite DB safely; updated UI badges.
- **Step 3 — Auth, Upload Security & Prompt Safety:** Strict JWT auth on all private routes, closed cross-user OKF/collection/document leaks, upload hardening, XML prompt-injection delimiters, rate-limit & security-header middleware, fixed frontend `kb_token` → `kb_access_token` mismatch.
- **Step 4 — Ingestion & OKF Upgrade:** Encrypted/scanned PDF detection, DOCX table extraction, `latin-1` TXT fallback, full-paper section extraction (`max_tokens=2500`), YAML-safe Markdown export, `okf/validator.py`, concept embeddings.
- **Step 5 — Hybrid RRF Search & Semantic OKF Enrichment:** Built `rag/search.py` and `okf/enrichment.py`, batched DB document lookups, surfaced `retrieval_mode`, `okf_expanded_chunks`, and traversed `relations` in the Research drawer.
- **Step 6 — Real Evaluation & Test Suite:** Built `services/evaluation/benchmark.py` (`Precision@K`, `Recall@K`, `MRR`, `citation_validity_score`, `claim_citation_coverage`, `compare_rag_vs_okf`) and `api/evaluation.py`; added unit + integration tests and deterministic offline mocks for `test_v2_platform.py`.
- **Step 7 — Celery/Redis Worker + Live Activity UI:** Rebuilt `workers/celery_app.py`, `workers/tasks.py`, `workers/dispatcher.py`; upgraded `TopHeader.tsx` into an interactive activity popover with polling and one-click Retry.
- **Step 8 (Pre-Deployment) — Migrations, Storage, Health & Docs:** Added `services/ingestion/storage.py`, `GET /api/health/ready`, synced Alembic migration `006`, modernized `docker-compose.yml` & `.env.example`, cleaned deprecation warnings (`lifespan`, `ConfigDict`, timezone-aware UTC), and refreshed `README.md`, `DEVELOPMENT_LOG.md`, and `INTERVIEW_PREP.md`.

## Deferred Until Deployment
- Managed PostgreSQL + `pgvector` hosting (Supabase / Neon / RDS)
- Cloud object storage implementation (S3 / GCS) behind `StorageBackend`
- Live Redis + Celery worker container deployment
- Production `SECRET_KEY`, locked CORS domain, TLS/reverse proxy, and CI/CD
