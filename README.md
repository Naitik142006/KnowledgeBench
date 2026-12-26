# KnowledgeBench

> **Research RAG and Knowledge Intelligence Platform**  
> Persistent multi-paper research library using **Hybrid RAG (Vector + Keyword + RRF + Reranking)** enriched with **Open Knowledge Format (OKF)** structured knowledge and grounded inline citations.

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?style=flat&logo=fastapi)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/Frontend-React_19_Vite_TS-61DAFB?style=flat&logo=react)](https://react.dev)
[![Embeddings](https://img.shields.io/badge/Embeddings-FastEmbed_BGE--small-336791?style=flat)](https://github.com/qdrant/fastembed)
[![Groq](https://img.shields.io/badge/LLM-Groq_Cloud_LPU-F55036?style=flat)](https://groq.com)
[![OKF](https://img.shields.io/badge/Spec-Open_Knowledge_Format-8B5CF6?style=flat)](https://github.com/GoogleCloudPlatform/open-knowledge-format)

---

## Core Architecture

1. **Standard Hybrid RAG is the foundation** — combines dense cosine similarity (`BAAI/bge-small-en-v1.5`, 384-d) with keyword search via **Reciprocal Rank Fusion (RRF)** and **reranking + deduplication** (`pgvector` + PostgreSQL FTS in prod, SQLite hybrid fallback locally).
2. **OKF enriches RAG (never replaces it)** — full-document section-based extraction identifies concepts, facts, limitations, and typed relationships (`relates_to`, `depends_on`, `contradicts`, `subconcept_of`, `applies_to`), validated against schema and lexical grounding rules, versioned in Git, and embedded for **semantic matching + 1-hop cross-paper chunk expansion**.
3. **Graceful fallback** — when no relevant OKF relations exist, standard Hybrid RAG answers normally without degraded quality or invented concepts.
4. **One unified cited answer** — single LLM call synthesizes one answer with inline citations `[1]`, `[2]` strictly mapped to real retrieved passages (hallucinated citation numbers are filtered out).

---

## 4 Primary Screens

| Screen | Route | Highlights |
| :--- | :--- | :--- |
| **Research Workspace** | `/` | Collection selector, dynamic suggestions (**Your Library** + live **Trending on arXiv** with refresh), optional arXiv discovery fallback, multi-turn conversation thread with rolling summary + recent 6-message window, clickable `[1]` citation badges, collapsible right drawer (**Sources** & **Connections**). |
| **My Library** | `/library` | 3 tabs: **Documents** (`.pdf`, `.docx`, `.txt` full-content upload with validation, status tracking, `Full PDF` vs `Abstract only` scope badges, reprocess/delete), **Discover Papers** (arXiv search & full-PDF import), **Collections**. |
| **Knowledge Explorer** | `/explorer` | 2 views: **Knowledge Graph** (curved arrows, collision-free edge labels, dynamic concept-type filter) and **Concepts** catalog. |
| **Research History** | `/history` | Saved multi-turn sessions, search, reopen session, Markdown export, delete. |

Header includes a live **Ingestion Activity** pill showing active/ready/failed jobs with one-click retry.

---

## Local Quickstart (No Cloud Required)

### 1. Backend
```powershell
cd KnowledgeBench\backend
pip install -r requirements.txt
# Ensure .env contains GROQ_API_KEY and DATABASE_URL=sqlite+aiosqlite:///./knowledgebench.db
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
- API Docs: `http://127.0.0.1:8000/api/docs`
- Liveness: `GET /api/health`
- Readiness: `GET /api/health/ready`

### 2. Frontend
```powershell
cd KnowledgeBench\frontend
npm install
npm run dev -- --port 5173
```
- App: `http://localhost:5173`

### 3. Tests & Build
```powershell
# Backend (deterministic offline suite; set LIVE_E2E=1 for live FastEmbed + Groq)
cd KnowledgeBench\backend
python -m pytest -v

# Frontend production build
cd KnowledgeBench\frontend
npm run build
```

---

## Security & Reliability Features

- **Strict JWT Auth:** All private endpoints (`/collections`, `/documents`, `/discovery`, `/research`, `/knowledge`, `/evaluation`) require valid Bearer tokens and enforce strict per-user ownership isolation.
- **Upload Hardening:** Extension allowlist (`.pdf`, `.docx`, `.txt`), chunked size limit (`MAX_UPLOAD_SIZE_MB=20`), header/magic-byte verification, binary `.txt` rejection, UUID filenames via `StorageBackend` (`LocalStorageBackend` now, swappable for S3/GCS later).
- **Prompt-Injection Defenses:** Retrieved passages, OKF triples, and extraction text wrapped inside XML delimiters (`<source_evidence>`, `<okf_knowledge>`, `<source_material>`) with explicit untrusted-data instructions.
- **Rate Limiting & Headers:** In-memory sliding-window limiter (`429`), security headers (`nosniff`, `DENY`, `strict-origin-when-cross-origin`), and production startup guard refusing default `SECRET_KEY`.
- **Durable Worker Ready:** Celery + Redis task (`app/workers/tasks.py`) with automatic retries & backoff, plus zero-config fallback to FastAPI `BackgroundTasks` when `USE_CELERY_WORKER=false`.
- **Honest Evaluation:** `POST /api/evaluation/benchmark` runs real Precision@K, Recall@K, MRR, and latency comparisons (Standard Hybrid RAG vs Hybrid RAG + OKF). Unmeasured quality fields in `evaluation_records` remain `NULL`.
- **LLM Router & Rate-Limit Resilience:** `services/llm.py` splits background concept extraction (`OKF_MODEL`, e.g. `openai/gpt-oss-20b`, serialized via `OKF_EXTRACTION_CONCURRENCY=1`) from user Q&A (`LLM_MODEL`, e.g. `qwen/qwen3.8-27b`) with automatic fallback (`FALLBACK_LLM_MODEL`, e.g. `openai/gpt-oss-120b`, or secondary OpenAI-compatible provider) on HTTP `429`/timeouts/`5xx`. Provider errors are sanitized and never saved to History.

---

## Measured Benchmark (6 Full-PDF arXiv Papers, 193 Chunks)

Evaluated via `compare_rag_vs_okf()` across 3 topics (*World Models*, *MultiHop-RAG*, *Speculative Decoding*) using `BAAI/bge-small-en-v1.5` embeddings (384-d) and 10 queries (2 directly targeting the concept-extracted paper, 8 distractor/other-topic queries):

| Configuration | Enriched Cases | Precision@3 | Recall@3 | MRR | Avg Retrieval Latency |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Before tuning (`min_sim=0.52`, no lexical gate) | 10 / 10 *(8 false)* | `0.9167` → `0.5833` | `0.85` | `0.95` | `71.4` → `84.2 ms` |
| Mid-tune (`min_sim=0.68`, no lexical gate) | 7 / 10 *(5 false)* | `0.8667` → `0.6833` | `0.85` | `0.95` | `77.9` → `85.7 ms` |
| **Final (`>=0.80` or `>=0.72` + lexical gate)** | **2 / 10 *(0 false)*** | **`0.8667` → `0.8667`** | **`0.85`** | **`0.95`** | **`68.7` → `72.6 ms`** |

Live synthesis check (`qwen/qwen3.8-27b`, `max_tokens=850` inside Groq `1,000 OTPM` cap): **23/23 valid citations (`1.00`)**, **80.0% claim citation coverage**, **87.6 ms retrieval latency**, zero HTTP 429 errors.

---

## Docker Compose (When Ready for Containers / Deployment)

```bash
cp .env.example .env   # set GROQ_API_KEY and a strong SECRET_KEY
docker compose up --build
```
Services: `db` (`pgvector/pgvector:pg15`), `redis` (`redis:7-alpine`), `backend`, `worker`, `frontend` (sharing `uploads_data` and `okf_bundles` volumes).
