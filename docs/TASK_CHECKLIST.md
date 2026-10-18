# KnowledgeBench Task Checklist

## Phase 0
- [x] Repository inspected and documented
- [x] Architecture decision document created
- [x] Task checklist created
- [x] .env.example created with all required variables
- [x] Risk register created

## Phase 1
- [x] Vite + React + TypeScript frontend scaffolded
- [x] FastAPI backend scaffolded
- [x] PostgreSQL + pgvector accessible (Connected to live Supabase cloud PostgreSQL with pgvector extension enabled)
- [ ] Redis accessible via Docker (docker-compose.yml ready)
- [x] Alembic configured with initial migration (users, workspaces)
- [x] Shared Pydantic schemas created
- [x] Global error handler added to FastAPI
- [x] Dark-mode CSS design tokens defined
- [x] Navigation shell (6 routes) renders without errors
- [x] Docker Compose configuration ready
- [x] Phase 1 smoke test passes (FastAPI health endpoint + unit tests + Vite build)

## Phase 2
- [x] Brave Search adapter implemented and tested (with automatic resilient DuckDuckGo live fallback)
- [x] arXiv adapter implemented and tested
- [x] Wikimedia adapter implemented and tested
- [x] Source normalization and deduplication implemented
- [x] Content chunking implemented (configurable size + overlap)
- [x] Embedding generation integrated (FastEmbed BGE-small-en-v1.5, 384 dims)
- [x] pgvector index created and populated on Supabase
- [x] Semantic search returns ranked results
- [x] Full-text (keyword) search implemented
- [x] Hybrid retrieval (semantic + keyword) implemented
- [x] RAG answer generation with citations implemented (Groq qwen/qwen3.8-27b)
- [x] Research history persisted to PostgreSQL
- [x] Research screen (Screen 1) functional end-to-end with live API
- [x] Phase 2 unit + integration tests pass

## Phase 3
- [x] OKF specification read and documented
- [x] OKF concept schema defined (Pydantic + DB)
- [x] OKF generation from source corpus implemented
- [x] OKF frontmatter validation implemented
- [x] OKF identifier uniqueness enforced
- [x] OKF internal link validation implemented
- [x] OKF source provenance preserved
- [x] OKF Git versioning (bundle snapshots) implemented
- [x] OKF concept retrieval implemented
- [x] Pipeline B (OKF-only) answer generation implemented
- [x] Hybrid index (OKF concepts + source passages) implemented
- [x] Pipeline C (Hybrid) answer generation implemented
- [x] All three pipelines answer the same question with same source corpus
- [x] Knowledge Explorer screen (Screen 3) functional
- [x] Phase 3 unit + integration tests pass

## Phase 4
- [x] Benchmark dataset format defined (JSONL schema)
- [x] Benchmark seed dataset created (≥ 20 questions)
- [x] Factual correctness metric implemented
- [x] Answer completeness metric implemented
- [x] Citation precision metric implemented
- [x] Citation coverage metric implemented
- [x] Retrieval recall metric implemented
- [x] Unsupported-claim rate metric implemented
- [x] Abstention behavior verified
- [x] LLM judge metric implemented (clearly labeled as automated estimate)
- [x] Answer-selection policy documented and implemented
- [x] Winner explanation generated
- [x] Insufficient-evidence state implemented
- [x] Pipeline Comparison screen (Screen 2) functional
- [x] Evaluation Dashboard (Screen 4) functional
- [x] Phase 4 evaluation tests pass

## Phase 5
- [x] Celery worker starts and processes tasks
- [x] Celery Beat scheduler starts
- [x] Source-refresh schedule model in DB
- [x] Content hashing skips unchanged sources
- [x] Incremental RAG index update on new/changed sources
- [x] Incremental OKF update on new/changed sources
- [x] Benchmark reruns triggered after meaningful changes
- [x] Regression alert logic implemented
- [x] Job history persisted with status, duration, errors
- [x] Retry + idempotency logic implemented
- [x] Manual run-now endpoint implemented
- [x] Automation Center screen (Screen 5) functional
- [x] Phase 5 integration tests pass


## Phase 6
- [x] JWT authentication implemented
- [x] Workspace-level authorization enforced on all endpoints
- [x] Rate limiting added
- [x] Cost budget enforcement per research run
- [x] All six frontend screens complete and responsive
- [x] Loading, empty, error, insufficient-evidence states on all screens
- [x] Research History screen (Screen 6) functional
- [x] Full unit test suite passes
- [x] Full integration test suite passes
- [x] Full evaluation test suite passes
- [x] Production smoke test passes
- [x] README complete with setup, architecture, demo workflow
- [x] docker-compose up starts the full application

