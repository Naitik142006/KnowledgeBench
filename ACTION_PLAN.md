# KnowledgeBench — Master AI Build Plan
### Complete Phase-by-Phase Implementation Guide for an AI Coding Agent

> **How to use this document**  
> Hand each Phase block to the AI as a self-contained prompt. The AI should complete every numbered task, run the listed tests, confirm they pass, then return a short status report before you hand it the next Phase. Never skip a Phase — each one builds on the last.

---

## Pre-Flight Checklist (Read Before Starting Any Phase)

Before the AI starts Phase 0, confirm you have or will obtain:

| Credential | Where to Get It | Required By |
|---|---|---|
| `BRAVE_API_KEY` | https://brave.com/search/api/ | Phase 2 |
| `OPENAI_API_KEY` (or other LLM) | https://platform.openai.com | Phase 2 |
| `OPENAI_EMBEDDING_MODEL` | Same account | Phase 2 |
| `POSTGRES_URL` | Local Docker or Supabase | Phase 1 |
| `REDIS_URL` | Local Docker or Upstash | Phase 5 |
| GitHub Personal Access Token | For Git versioning of OKF bundles | Phase 3 |

arXiv and Wikimedia are **public APIs** — no keys required.

---

## Repository Root

All code lives at `c:\Users\NAITIK\OneDrive\Desktop\KnowledgeBench\KnowledgeBench`.  
The AI must **never** use `/tmp` or any path outside the workspace.

---

# PHASE 0 — Inspect, Understand, and Plan

**Objective:** Produce a documented understanding of the empty repository and a concrete task checklist the agent will tick off across all phases.

---

### 0.1 Repository Inspection

**AI Instructions:**

1. Run `git log --oneline -20` to see any existing commits.
2. Run `ls -la` (or PowerShell `Get-ChildItem -Force`) at the repo root.
3. Confirm that only `.git/` and `README.md` exist.
4. Read `README.md` fully.
5. Report: "Repository is essentially empty. Safe to scaffold from scratch."

---

### 0.2 Architecture Decision Document

**AI Instructions:**

Create the file `docs/ARCHITECTURE.md` with the following content (fill in rationale for each choice):

```markdown
# KnowledgeBench Architecture

## Stack Decisions
| Layer | Technology | Rationale |
|---|---|---|
| Frontend | React 18 + TypeScript + Vite | Fast HMR, strong typing, wide ecosystem |
| Styling | Vanilla CSS + CSS custom properties | Zero-dependency, full control, dark-mode tokens |
| Backend | FastAPI (Python 3.11) | Async, auto OpenAPI docs, Pydantic v2 |
| Database | PostgreSQL 15 + pgvector extension | Relational + vector search in one place |
| Full-text search | PostgreSQL tsvector/tsquery | No extra service needed for lexical search |
| Cache & broker | Redis 7 | Standard Celery broker, fast cache |
| Background jobs | Celery 5 + celery-beat | Mature, reliable, supports cron + interval |
| Embeddings | OpenAI text-embedding-3-small | Cost-efficient, 1536 dims, good quality |
| LLM | OpenAI gpt-4o-mini (default) | Cost-controlled; swappable via provider interface |
| OKF versioning | Git (subprocess + dulwich) | Native VCS for bundle snapshots |
| Containerization | Docker + docker-compose | Reproducible local and production environments |

## Directory Layout (target)
knowledgebench/
├── backend/
│   ├── app/
│   │   ├── api/              # FastAPI routers
│   │   ├── core/             # Config, security, logging
│   │   ├── db/               # SQLAlchemy models, migrations (Alembic)
│   │   ├── services/         # Business logic
│   │   │   ├── connectors/   # Brave, arXiv, Wikimedia adapters
│   │   │   ├── rag/          # Chunking, embedding, retrieval
│   │   │   ├── okf/          # OKF generation, validation, versioning
│   │   │   ├── hybrid/       # Hybrid retrieval
│   │   │   ├── evaluation/   # Metrics, answer selection
│   │   │   └── scheduler/    # Celery tasks and beat schedule
│   │   ├── schemas/          # Pydantic request/response models
│   │   └── workers/          # Celery app and task registration
│   ├── tests/
│   │   ├── unit/
│   │   ├── integration/
│   │   └── evaluation/
│   ├── alembic/
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── pages/
│   │   ├── hooks/
│   │   ├── api/              # Typed API client
│   │   ├── store/            # Zustand state
│   │   └── styles/           # Global CSS, design tokens
│   ├── index.html
│   ├── vite.config.ts
│   └── Dockerfile
├── okf_bundles/              # Git-versioned OKF knowledge files
├── benchmark/                # Benchmark dataset JSONL files
├── docs/
├── docker-compose.yml
├── .env.example
└── README.md
```

---

### 0.3 Task Checklist

**AI Instructions:**

Create `docs/TASK_CHECKLIST.md`. This file must be updated by the AI at the end of every phase by changing `[ ]` to `[x]` for completed items.

```markdown
# KnowledgeBench Task Checklist

## Phase 0
- [ ] Repository inspected and documented
- [ ] Architecture decision document created
- [ ] Task checklist created
- [ ] .env.example created with all required variables
- [ ] Risk register created

## Phase 1
- [ ] Vite + React + TypeScript frontend scaffolded
- [ ] FastAPI backend scaffolded
- [ ] PostgreSQL + pgvector accessible via Docker
- [ ] Redis accessible via Docker
- [ ] Alembic configured with initial migration (users, workspaces)
- [ ] Shared Pydantic schemas created
- [ ] Global error handler added to FastAPI
- [ ] Dark-mode CSS design tokens defined
- [ ] Navigation shell (6 routes) renders without errors
- [ ] Docker Compose runs all services
- [ ] Phase 1 smoke test passes

## Phase 2
- [ ] Brave Search adapter implemented and tested
- [ ] arXiv adapter implemented and tested
- [ ] Wikimedia adapter implemented and tested
- [ ] Source normalization and deduplication implemented
- [ ] Content chunking implemented (configurable size + overlap)
- [ ] Embedding generation integrated
- [ ] pgvector index created and populated
- [ ] Semantic search returns ranked results
- [ ] Full-text (keyword) search implemented
- [ ] Hybrid retrieval (semantic + keyword) implemented
- [ ] RAG answer generation with citations implemented
- [ ] Research history persisted to PostgreSQL
- [ ] Research screen (Screen 1) functional end-to-end
- [ ] Phase 2 unit + integration tests pass

## Phase 3
- [ ] OKF specification read and documented
- [ ] OKF concept schema defined (Pydantic + DB)
- [ ] OKF generation from source corpus implemented
- [ ] OKF frontmatter validation implemented
- [ ] OKF identifier uniqueness enforced
- [ ] OKF internal link validation implemented
- [ ] OKF source provenance preserved
- [ ] OKF Git versioning (bundle snapshots) implemented
- [ ] OKF concept retrieval implemented
- [ ] Pipeline B (OKF-only) answer generation implemented
- [ ] Hybrid index (OKF concepts + source passages) implemented
- [ ] Pipeline C (Hybrid) answer generation implemented
- [ ] All three pipelines answer the same question with same source corpus
- [ ] Knowledge Explorer screen (Screen 3) functional
- [ ] Phase 3 unit + integration tests pass

## Phase 4
- [ ] Benchmark dataset format defined (JSONL schema)
- [ ] Benchmark seed dataset created (≥ 20 questions)
- [ ] Factual correctness metric implemented
- [ ] Answer completeness metric implemented
- [ ] Citation precision metric implemented
- [ ] Citation coverage metric implemented
- [ ] Retrieval recall metric implemented
- [ ] Unsupported-claim rate metric implemented
- [ ] Abstention behavior verified
- [ ] LLM judge metric implemented (clearly labeled as automated estimate)
- [ ] Answer-selection policy documented and implemented
- [ ] Winner explanation generated
- [ ] Insufficient-evidence state implemented
- [ ] Pipeline Comparison screen (Screen 2) functional
- [ ] Evaluation Dashboard (Screen 4) functional
- [ ] Phase 4 evaluation tests pass

## Phase 5
- [ ] Celery worker starts and processes tasks
- [ ] Celery Beat scheduler starts
- [ ] Source-refresh schedule model in DB
- [ ] Content hashing skips unchanged sources
- [ ] Incremental RAG index update on new/changed sources
- [ ] Incremental OKF update on new/changed sources
- [ ] Benchmark reruns triggered after meaningful changes
- [ ] Regression alert logic implemented
- [ ] Job history persisted with status, duration, errors
- [ ] Retry + idempotency logic implemented
- [ ] Manual run-now endpoint implemented
- [ ] Automation Center screen (Screen 5) functional
- [ ] Phase 5 integration tests pass

## Phase 6
- [ ] JWT authentication implemented
- [ ] Workspace-level authorization enforced on all endpoints
- [ ] Rate limiting added
- [ ] Cost budget enforcement per research run
- [ ] All six frontend screens complete and responsive
- [ ] Loading, empty, error, insufficient-evidence states on all screens
- [ ] Research History screen (Screen 6) functional
- [ ] Full unit test suite passes
- [ ] Full integration test suite passes
- [ ] Full evaluation test suite passes
- [ ] Production smoke test passes
- [ ] README complete with setup, architecture, demo workflow
- [ ] docker-compose up starts the full application
```

---

### 0.4 `.env.example`

**AI Instructions:**

Create `.env.example` at the repo root:

```env
# ── LLM ──────────────────────────────────────────────────────────
OPENAI_API_KEY=sk-REPLACE_ME
OPENAI_LLM_MODEL=gpt-4o-mini
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
OPENAI_EMBEDDING_DIMS=1536

# ── Search ───────────────────────────────────────────────────────
BRAVE_API_KEY=REPLACE_ME
BRAVE_SEARCH_COUNT=10

# ── Database ─────────────────────────────────────────────────────
POSTGRES_USER=kb_user
POSTGRES_PASSWORD=kb_password
POSTGRES_DB=knowledgebench
POSTGRES_HOST=localhost
POSTGRES_PORT=5432
DATABASE_URL=postgresql+asyncpg://kb_user:kb_password@localhost:5432/knowledgebench

# ── Redis ────────────────────────────────────────────────────────
REDIS_URL=redis://localhost:6379/0
CELERY_BROKER_URL=redis://localhost:6379/1
CELERY_RESULT_BACKEND=redis://localhost:6379/2

# ── Security ─────────────────────────────────────────────────────
SECRET_KEY=REPLACE_WITH_64_CHAR_RANDOM_HEX
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=1440

# ── Cost Controls ────────────────────────────────────────────────
MAX_TOKENS_PER_RUN=8000
MAX_COST_USD_PER_RUN=0.50

# ── OKF ──────────────────────────────────────────────────────────
OKF_BUNDLES_DIR=./okf_bundles
OKF_GIT_AUTHOR_NAME=KnowledgeBench
OKF_GIT_AUTHOR_EMAIL=bot@knowledgebench.local

# ── Application ──────────────────────────────────────────────────
ENVIRONMENT=development
BACKEND_CORS_ORIGINS=http://localhost:5173
LOG_LEVEL=INFO
```

---

### 0.5 Risk Register

**AI Instructions:**

Create `docs/RISKS.md`:

```markdown
# Risk Register

| # | Risk | Likelihood | Impact | Mitigation |
|---|------|-----------|--------|-----------|
| 1 | Brave API key not yet obtained | High | High | Mock adapter ready; feature flag disables live call |
| 2 | OpenAI costs exceed budget during development | Medium | Medium | Use gpt-4o-mini; enforce MAX_COST_USD_PER_RUN |
| 3 | pgvector not installed in Postgres image | Low | High | Use pgvector/pgvector Docker image |
| 4 | OKF spec ambiguity | Medium | Medium | Read official spec before coding; document assumptions |
| 5 | Celery + Beat misconfiguration in Windows dev | Medium | Medium | Use Docker for all background workers |
| 6 | arXiv rate limits (3 req/s) | Low | Low | Add 0.5 s delay between requests |
| 7 | Wikimedia content license restrictions | Low | Medium | Store only excerpts; link to source |
| 8 | LLM prompt injection via retrieved content | Medium | High | Sanitize retrieved text; use system/user roles correctly |
```

---

### Phase 0 — Completion Test

**AI must verify:**
- `docs/ARCHITECTURE.md` exists and has content.
- `docs/TASK_CHECKLIST.md` exists with all items unchecked.
- `.env.example` exists with all variables listed.
- `docs/RISKS.md` exists.
- `README.md` is updated to say "See docs/ for architecture and setup."

---

*(Phases 1 through 6 follow in the master plan)*
