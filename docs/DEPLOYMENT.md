# KnowledgeBench - Production Deployment Guide

This guide provides end-to-end instructions for deploying KnowledgeBench to production using either **Cloud PaaS (Vercel + Render/Railway + Supabase)** or **Self-Hosted Docker Compose**.

---

## 1. Architecture Overview

- **Frontend**: Vite + React 18 SPA (Vanilla CSS, Glassmorphism, dynamic SVG charts, Cytoscape knowledge graphs).
- **Backend API**: FastAPI (Python 3.11/3.13), Uvicorn ASGI server.
- **Background Tasks**: Celery Worker & Beat scheduler with Redis broker.
- **Database**: PostgreSQL 15+ with `pgvector` extension enabled (e.g. Supabase, Neon, or Docker pgvector).
- **LLM & Search APIs**: Groq (Qwen 2.5 72B / 3.8 27B / LLaMA 3.3 70B), Brave Search API.

---

## 2. Environment Variables Checklist

### Backend `.env`
| Variable | Description | Example / Recommended |
|---|---|---|
| `ENVIRONMENT` | Environment name | `production` |
| `DATABASE_URL` | Async PostgreSQL connection string | `postgresql+asyncpg://postgres:pass@db.xxx.supabase.co:5432/postgres` |
| `REDIS_URL` | Redis instance for cache & Celery | `redis://default:pass@redis-host:6379/0` |
| `CELERY_BROKER_URL` | Celery broker URL | `redis://default:pass@redis-host:6379/1` |
| `CELERY_RESULT_BACKEND` | Celery results backend | `redis://default:pass@redis-host:6379/2` |
| `GROQ_API_KEY` | Groq cloud API key | `gsk_...` |
| `LLM_MODEL` | Groq model identifier | `qwen/qwen3.8-27b` or `llama-3.3-70b-versatile` |
| `BRAVE_API_KEY` | Brave Search API key | `BSA...` |
| `SECRET_KEY` | JWT signing secret | 64-char random hex string (`openssl rand -hex 32`) |
| `BACKEND_CORS_ORIGINS` | Allowed frontend domains or `*` | `https://knowledgebench.vercel.app,https://mycustomdomain.com` |
| `LOG_LEVEL` | Logging verbosity | `INFO` |

### Frontend `.env.production`
| Variable | Description | Example |
|---|---|---|
| `VITE_API_URL` | Public URL of the FastAPI backend | `https://knowledgebench-api.onrender.com` |

---

## 3. Option A: Cloud Deployment (Recommended)

### Step 1: Database (Supabase with pgvector)
1. Create a project at [supabase.com](https://supabase.com).
2. Go to **Database** -> **Extensions** -> Search for `vector` and enable `pgvector`.
3. In Project Settings -> Database, copy the **URI Connection string** (Session or Transaction pooler, port 5432 or 6543).
4. Format it with `postgresql+asyncpg://...` (e.g., replace `postgres://` with `postgresql+asyncpg://`).

### Step 2: Backend API (Render or Railway)
1. **Repository**: Link your GitHub repository.
2. **Root Directory**: `backend`
3. **Environment**: Python 3.11
4. **Build Command**: `pip install -r requirements.txt`
5. **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
6. Add all Backend environment variables from Section 2.
7. Note down your public backend URL (e.g. `https://knowledgebench-api.onrender.com`).

### Step 3: Background Worker & Scheduler (Optional for scheduled monitors)
1. On Render/Railway, create a background worker service using the same repo.
2. Worker Start Command: `celery -A app.workers.celery_app worker --loglevel=info`
3. Beat Scheduler Start Command: `celery -A app.workers.celery_app beat --loglevel=info`

### Step 4: Frontend (Vercel)
1. Import repository at [vercel.com](https://vercel.com).
2. **Root Directory**: `frontend`
3. **Framework Preset**: Vite
4. **Build Command**: `npm run build`
5. **Output Directory**: `dist`
6. **Environment Variable**:
   - `VITE_API_URL`: Your backend URL from Step 2 (e.g. `https://knowledgebench-api.onrender.com`).
7. Deploy. `vercel.json` already handles SPA routing fallbacks.

---

## 4. Option B: Self-Hosted Docker Compose

Deploy the complete stack on a VPS (Ubuntu / Debian / Amazon Linux):

```bash
# 1. Clone repository
git clone https://github.com/your-username/KnowledgeBench.git
cd KnowledgeBench

# 2. Configure .env
cp .env.example .env
nano .env  # set GROQ_API_KEY, BRAVE_API_KEY, and a strong SECRET_KEY

# 3. Launch full stack with Docker Compose
docker compose up -d --build

# 4. Check status
docker compose ps
docker compose logs -f backend
```

Services exposed:
- **Frontend**: `http://<your-server-ip>:5173`
- **Backend API**: `http://<your-server-ip>:8000/api/docs`

---

## 5. Post-Deployment Verification

1. **Health Check**:
   ```bash
   curl -s https://<your-backend-domain>/api/health | jq .
   # Expected: {"status":"healthy","database":"connected","environment":"production"}
   ```
2. **Evaluation API**:
   ```bash
   curl -s https://<your-backend-domain>/api/evaluations/stats | jq .
   ```
3. **Frontend UI**:
   - Open your deployed URL.
   - Run a research query (e.g. "Transformer KV Cache").
   - Open **Evaluations Dashboard**:
     - Verify real-time trend line renders dynamically.
     - Use **"Live Real-Time Pipeline Evaluation on Custom Input"** to grade custom queries live.
   - Test Sign Up and Login with real user credentials (guest exploration works without authentication).
