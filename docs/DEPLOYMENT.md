# KnowledgeBench — Production Deployment Guide

End-to-end guide for deploying **KnowledgeBench** using either **Cloud PaaS (Vercel + Render/Railway + Supabase/Neon)** or **Self-Hosted Docker Compose**.

---

## 1. Architecture Overview

- **Frontend:** React 19 + TypeScript + Vite SPA (route-split chunks, SVG knowledge graph).
- **Backend API:** FastAPI (Python 3.11/3.13) served by Uvicorn.
- **Background Worker:** Celery worker with Redis broker (automatically falls back to FastAPI `BackgroundTasks` locally when `USE_CELERY_WORKER=false`).
- **Database:** PostgreSQL 15+ with `pgvector` extension enabled (`pgvector_fts_rrf` hybrid retrieval).
- **Embeddings:** Local FastEmbed ONNX (`BAAI/bge-small-en-v1.5`, 384-d — no external embedding API key needed).
- **LLM & Paper Discovery:** Groq Cloud (`qwen/qwen3.8-27b`, or OpenAI fallback) + public arXiv API (full PDF download with honest abstract-only fallback).
- **File Storage:** `LocalStorageBackend` with a persistent disk/volume (`uploads_data`), or swap in an S3/R2/GCS adapter via `StorageBackend`.

---

## 2. Required Environment Variables

### Backend
| Variable | Description | Example / Recommended |
|---|---|---|
| `ENVIRONMENT` | Runtime environment (`production` enforces non-default `SECRET_KEY`) | `production` |
| `SECRET_KEY` | JWT signing key (≥ 32 chars) | `openssl rand -hex 32` |
| `DATABASE_URL` | Async PostgreSQL connection string | `postgresql+asyncpg://user:pass@host:5432/knowledgebench` |
| `REDIS_URL` | Redis URL (Celery + shared rate limiter) | `redis://default:pass@redis-host:6379/0` |
| `CELERY_BROKER_URL` | Celery broker URL | `redis://default:pass@redis-host:6379/1` |
| `CELERY_RESULT_BACKEND` | Celery result backend URL | `redis://default:pass@redis-host:6379/2` |
| `USE_CELERY_WORKER` | Enable Celery worker dispatch | `true` |
| `GROQ_API_KEY` | Groq API key | `gsk_...` |
| `LLM_MODEL` | Primary synthesis model | `qwen/qwen3.8-27b` |
| `OKF_MODEL` | Optional separate model for background concept extraction (saves chat quota) | `openai/gpt-oss-20b` |
| `FALLBACK_LLM_MODEL` | Optional fallback model triggered automatically on HTTP `429`/5xx | `openai/gpt-oss-120b` |
| `FALLBACK_LLM_BASE_URL` | Optional secondary OpenAI-compatible provider URL | *(blank = same provider)* |
| `FALLBACK_LLM_API_KEY` | Optional secondary provider API key | *(blank = same key)* |
| `LLM_MAX_TOKENS` | Max output tokens per answer (`850` fits Groq 1,000 OTPM cap) | `850` |
| `OKF_MAX_TOKENS` | Max output tokens per extracted section | `750` |
| `OKF_MAX_SECTIONS` | Evenly sampled full-span sections per paper during extraction | `3` |
| `OKF_EXTRACTION_CONCURRENCY` | Max parallel background PDF extractions (prevents 429 bursts) | `1` |
| `OKF_CROSS_DOC_MIN_SIM` | Cosine threshold for cross-document concept linking | `0.80` |
| `OKF_CROSS_DOC_MIN_LEXICAL` | Distinctive lexical overlap threshold for cross-doc linking | `0.25` |
| `OKF_PROVENANCE_MIN_SCORE` | Minimum grounding score to attach a chunk ID to a concept/relation | `0.32` |
| `OKF_PROVENANCE_MAX_CHUNKS` | Max verified provenance chunk IDs per concept/relation | `3` |
| `RETRIEVAL_DIVERSITY_MODE` | `auto` (V3 intent-gated), `always` (unconditional), or `off` | `auto` |
| `RETRIEVAL_MAX_CHUNKS_PER_DOC` | Soft-cap per document when diversity is active | `3` |
| `RETRIEVAL_DOC_DIVERSITY_PENALTY` | Per-repeat-document score penalty on competitive candidates | `0.08` |
| `RETRIEVAL_DIVERSITY_MIN_SCORE_RATIO` | Minimum fraction of top score eligible for diversity penalty | `0.72` |
| `SESSION_SUMMARY_WINDOW` | Recent chat messages kept verbatim in follow-up context | `6` |
| `SESSION_SUMMARY_TRIGGER` | Older messages required before refreshing rolling summary | `4` |
| `SESSION_SUMMARY_MAX_TOKENS` | Max output tokens for rolling conversation summary | `300` |
| `EMBEDDING_MODEL` | FastEmbed model | `BAAI/bge-small-en-v1.5` |
| `EMBEDDING_DIMS` | Embedding dimension | `384` |
| `UPLOAD_STORAGE_DIR` | Persistent directory for uploaded/imported PDFs | `/uploads/storage` |
| `OKF_BUNDLES_DIR` | Directory for generated knowledge bundles | `/okf_bundles` |
| `MAX_UPLOAD_SIZE_MB` | Upload & arXiv PDF size limit | `20` |
| `RATE_LIMIT_PER_MINUTE` | Requests/min per user or IP | `60` |
| `BACKEND_CORS_ORIGINS` | Comma-separated exact frontend origin(s) | `https://your-app.vercel.app` |
| `LOG_LEVEL` | Logging verbosity | `INFO` |

> **Groq Rate-Limit Note:** On Groq's free/on-demand tier, `qwen/qwen3.8-27b` enforces `1,000 OTPM` (output tokens per minute). Keep `LLM_MAX_TOKENS=850` and `OKF_MAX_TOKENS=850` on that tier, or upgrade to a higher-OTPM tier / model before supporting concurrent users.

### Frontend
| Variable | Description | Example |
|---|---|---|
| `VITE_API_URL` | Public URL of the deployed FastAPI backend | `https://knowledgebench-api.onrender.com` |
| `VITE_API_PROXY_TARGET` | Dev/Compose proxy target only | `http://backend:8000` |

---

## 3. Option A: Cloud PaaS (Vercel + Render/Railway + Supabase)

### Step 1: PostgreSQL with `pgvector` (Supabase / Neon)
1. Provision a PostgreSQL 15+ database.
2. Enable the `vector` extension (`CREATE EXTENSION IF NOT EXISTS vector;`).
3. Use the `postgresql+asyncpg://...` URI format for `DATABASE_URL`.

### Step 2: Backend API (Render / Railway)
1. Root directory: `backend`
2. Build command: `pip install -r requirements.txt`
3. Release / pre-start command: `alembic upgrade head`
4. Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
5. Attach a **persistent disk** mounted at `/uploads/storage` (otherwise redeploys wipe uploaded PDFs) — or plug S3/R2 into `app/services/ingestion/storage.py`.
6. Set all Backend env vars from Section 2.

### Step 3: Background Worker (Render / Railway)
1. Use the same `backend` directory, env vars, and shared volume/storage.
2. Start command: `celery -A app.workers.celery_app worker --loglevel=info`
   *(No `beat` scheduler process is needed.)*

### Step 4: Frontend (Vercel)
1. Root directory: `frontend`, Framework: **Vite**
2. Build command: `npm run build`, Output directory: `dist`
3. Set `VITE_API_URL` to your deployed backend URL.
4. `frontend/vercel.json` already handles SPA route rewrites.

---

## 4. Option B: Self-Hosted Docker Compose

```bash
git clone https://github.com/your-username/KnowledgeBench.git
cd KnowledgeBench
cp .env.example .env  # set GROQ_API_KEY and a strong 64-char SECRET_KEY
docker compose up -d --build
docker compose exec backend alembic upgrade head
docker compose ps
```

Services: `db` (`pgvector/pgvector:pg15`), `redis` (`redis:7-alpine`), `backend` (`:8000`), `worker`, `frontend` (`:5173`, proxying `/api` to `http://backend:8000`).

---

## 5. Post-Deployment Verification

```bash
# Liveness
curl -s https://<backend>/api/health
# Expected: {"status":"ok","service":"knowledgebench-api"}

# Readiness (DB connection + worker mode)
curl -s https://<backend>/api/health/ready
# Expected: {"status":"ready","database":{"connected":true,"dialect":"postgresql"},"worker_mode":"celery"}
```

Then walk through the UI:
1. Guest view (`/`) shows live **Trending on arXiv** cards (no private data, no 401 errors on `/library`, `/explorer`, `/history`).
2. Register an account, create a collection, upload a PDF/DOCX/TXT, and import one arXiv paper (verify `Full PDF` vs `Abstract only` badge).
3. Wait for `Ready` in the header **Ingestion Activity** pill.
4. Ask a multi-paper question + follow-up on `/`, click inline `[1]` citations, inspect **Sources** & **Connections**.
5. Check **Knowledge Explorer** (`/explorer`) dynamic concept-type filter & curved graph labels, and **Research History** (`/history`) reopen/export.
