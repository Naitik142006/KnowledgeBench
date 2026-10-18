# KnowledgeBench 🧠⚡
> **Production-Grade AI Research & Knowledge-Evaluation Platform**  
> Comparing Traditional RAG, Open Knowledge Format (OKF) Graphs, and Hybrid Fusion on real-time evidence.

[![FastAPI](https://img.shields.io/badge/Backend-FastAPI-009688?style=flat&logo=fastapi)](https://fastapi.tiangolo.com)
[![React](https://img.shields.io/badge/Frontend-React_18_Vite_TS-61DAFB?style=flat&logo=react)](https://react.dev)
[![PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL_pgvector-336791?style=flat&logo=postgresql)](https://github.com/pgvector/pgvector)
[![Groq](https://img.shields.io/badge/LLM-Groq_Cloud_LPU-F55036?style=flat)](https://groq.com)
[![Celery](https://img.shields.io/badge/Workers-Celery_+_Redis-37814A?style=flat&logo=celery)](https://docs.celeryq.dev)

---



## 📌 Executive Summary
**KnowledgeBench** is an end-to-end AI platform engineered to evaluate and benchmark how different AI answering architectures perform on the exact same research questions and external evidence corpus:

1. **Pipeline A (Traditional RAG):** Blind passage chunking (350 tokens), 384-d dense vector embeddings (`BAAI/bge-small-en-v1.5`), and cosine similarity retrieval in PostgreSQL with pgvector.
2. **Pipeline B (OKF Concept Graph):** Structured ontology extraction with YAML frontmatter, typed concept relationships (`relates_to`, `depends_on`, `contradicts`, `subconcept_of`), and Git-versioned immutable knowledge bundles.
3. **Pipeline C (Hybrid Fusion):** Fuses structured graph triples with raw retrieved passages to synthesize verified answers with zero terminology confusion and the highest factual correctness (92/100).

---

## 🏛 Architecture Overview

```mermaid
flowchart TD
    User([User / Browser]) <--> ReactUI[React 18 + Vite Frontend\nDark-Mode Design Tokens]
    ReactUI <--> FastAPI[FastAPI REST API Server\nAsync ASGI Non-Blocking I/O]

    subgraph External_Connectors[Multi-Source Research Ingestion]
        FastAPI --> Brave[Brave Search API\nw/ DuckDuckGo Fallback]
        FastAPI --> ArXiv[arXiv Atom XML API]
        FastAPI --> Wiki[Wikimedia REST API]
    end

    subgraph Data_Processing[Ingestion & Graph Extraction]
        FastAPI --> Normalizer[Deduplication & URL Canonicalizer]
        Normalizer --> FastEmbed[Local FastEmbed ONNX\nBAAI/bge-small-en-v1.5 384-d]
        Normalizer --> OKFExtract[OKF Concept & Relation Extractor]
        OKFExtract --> GitStore[Local Git Versioning Store\nCommit SHAs]
    end

    subgraph Tri_Pipeline_Execution[Concurrent Tri-Pipeline Synthesis]
        FastAPI --> PipeA[Pipeline A: Traditional RAG]
        FastAPI --> PipeB[Pipeline B: OKF Graph Traversal]
        FastAPI --> PipeC[Pipeline C: Hybrid Fusion]
        PipeA --> Groq[Groq LPU Cloud: Qwen 27B / Llama 3]
        PipeB --> Groq
        PipeC --> Groq
    end

    subgraph Evaluation_Engine[Automated LLM Judge & Metrics]
        Groq --> MetricsEngine[6-Metric Benchmark Engine\nCorrectness, Completeness, Citations,\nHallucination, Recall, Abstention]
        MetricsEngine --> LLMJudge[Automated LLM Judge\nTemperature 0.1 Structured JSON]
    end

    subgraph Persistence[Cloud Database & Storage]
        FastEmbed --> Supabase[(Supabase Cloud PostgreSQL\npgvector Cosine Indexes)]
        OKFExtract --> Supabase
        MetricsEngine --> Supabase
    end

    subgraph Background_Workers[Automation & Re-Indexing]
        CeleryBeat[Celery Beat Scheduler] --> RedisQueue[Redis Broker]
        RedisQueue --> CeleryWorker[Celery Task Worker]
        CeleryWorker --> Hasher[SHA-256 Content Hasher\nIdempotent Skip]
        CeleryWorker --> Regression[Regression Alert Guardrail]
        Regression --> Supabase
    end
```

---

## 🖥 6-Screen Responsive Dark-Mode UI

| Screen | Purpose | Highlights |
| :--- | :--- | :--- |
| **1. Research Screen** | Live multi-source query execution | 4-step progress stepper, real-time citation pills `[1]`, `[2]`, source metadata modal, pipeline scorecards. |
| **2. Pipeline Comparison** | Head-to-head architectural analysis | Side-by-side RAG vs OKF vs Hybrid inspection, latency badges, strength/weakness matrices, winner highlight. |
| **3. Research History** | Historical knowledge repository | Search filter, winner breakdown, previous query re-runs, and full evaluation scores. |
| **4. Knowledge Explorer** | Interactive concept graph visualization | Dynamic SVG network, concept type badges, confidence metrics, and Git commit SHA tags. |
| **5. Evaluation Dashboard** | Multi-dimensional benchmarking | Win-rate donut chart, accuracy bars across 6 metrics, score trend lines, one-click benchmark runner. |
| **6. Automation Center** | Scheduled ingestion & continuous monitoring | Cron schedule cards, SHA-256 skip telemetry, job history timeline, regression alerts, new schedule modal. |

---

## ⚡ Tech Stack & Design Rationale

- **FastAPI (Python 3.11+):** Native `async/await` enables non-blocking concurrent querying across Web, arXiv, and Wikipedia APIs without thread lock.
- **PostgreSQL + pgvector:** Consolidates relational data (users, schedules, evaluations) and 384-dimensional dense vectors into a single ACID-compliant database.
- **FastEmbed (`BAAI/bge-small-en-v1.5`):** Runs locally via ONNX Runtime on CPU in under 10ms with zero API token costs, zero rate limits, and 75% memory reduction over 1536-d vectors.
- **Groq Cloud LPU Inference:** Generates over 300 tokens/sec on `qwen/qwen3.8-27b`, driving total tri-pipeline generation latency below 2 seconds.
- **Celery + Redis:** Distributed asynchronous workers with Celery Beat periodic scheduler and automatic fallback to FastAPI `BackgroundTasks`.
- **React 18 + Vite + TypeScript:** Modern dark-mode interface (`#080c14` background, `#0d1527` cards, cyan/emerald accents) with sub-300ms production builds.

---

## 🚀 Quick Start Guide

### Option 1: Run with Docker Compose (Recommended)

```bash
# Clone the repository
git clone https://github.com/Naitik142006/KnowledgeBench.git
cd KnowledgeBench

# Configure your environment
cp .env.example .env
# Fill in your GROQ_API_KEY in .env

# Spin up all services (Database, Redis, Backend, Celery Worker, Celery Beat, Frontend)
docker-compose up --build
```
- **Frontend:** `http://localhost:5173`
- **Backend API & Swagger Docs:** `http://localhost:8000/api/docs`

---

### Option 2: Local Development Setup

#### 1. Backend Setup
```bash
cd backend
python -m venv venv
# Windows:
venv\Scripts\activate
# Linux/macOS:
source venv/bin/activate

pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

#### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```

---

## 🧪 Testing & Verification

KnowledgeBench includes 27 comprehensive unit and integration tests:

```bash
cd backend
pytest tests -v
```

```
tests/integration/test_auth_api.py::test_auth_and_history_endpoints PASSED
tests/integration/test_automation_api.py::test_automation_api_endpoints PASSED
tests/integration/test_connectors.py::test_arxiv_atom_xml_parsing PASSED
tests/unit/test_auth.py::test_password_hashing_and_verification PASSED
tests/unit/test_auth.py::test_create_and_decode_jwt PASSED
tests/unit/test_auth.py::test_rate_limiter PASSED
tests/unit/test_auth.py::test_cost_budget_enforcement PASSED
tests/unit/test_automation.py::test_compute_content_hash_consistency PASSED
tests/unit/test_automation.py::test_is_content_changed PASSED
tests/unit/test_automation.py::test_detect_score_regression PASSED
tests/unit/test_automation.py::test_compute_next_run PASSED
tests/unit/test_chunker.py::test_chunker_empty_input PASSED
tests/unit/test_chunker.py::test_chunker_respects_token_budget PASSED
tests/unit/test_chunker.py::test_token_counter PASSED
tests/unit/test_config.py::test_settings_load PASSED
tests/unit/test_evaluation.py::test_calculate_citation_precision PASSED
tests/unit/test_evaluation.py::test_calculate_citation_coverage PASSED
tests/unit/test_evaluation.py::test_calculate_answer_completeness PASSED
tests/unit/test_evaluation.py::test_calculate_hallucination_rate PASSED
tests/unit/test_evaluation.py::test_compute_all_metrics_hybrid PASSED
tests/unit/test_evaluation.py::test_load_seed_benchmark_dataset PASSED
tests/unit/test_health.py::test_health_check_endpoint PASSED
tests/unit/test_normalizer.py::test_normalize_text PASSED
tests/unit/test_normalizer.py::test_canonicalize_url PASSED
tests/unit/test_normalizer.py::test_deduplicate_sources PASSED
tests/unit/test_okf.py::test_generate_concept_markdown PASSED
tests/unit/test_okf.py::test_okf_bundle_schema_validation PASSED

====================== 27 passed in 20.87s ======================
```

Frontend bundle validation:
```bash
cd frontend
npm run build
# Built in ~250ms with zero errors
```

---

## 🔒 Security & Tenant Isolation

- **JWT Authentication:** Cryptographically signed tokens using `bcrypt` password hashing and HS256 tokens.
- **Multi-Tenancy:** Each user has an isolated `Workspace` ID attached to all research requests, knowledge bundles, and schedules.
- **Cost Budget Guardrails:** Rejects any research request exceeding `$0.50` estimated cost or `8,000` tokens.
- **Sliding Window Rate Limiter:** Protects public endpoints against brute-force attacks and token draining.
- **1-Click Demo Login:** Dedicated recruiter/reviewer login button (`naitik@example.com`) for seamless portfolio demonstrations.

---

## 📄 License
MIT License. Built for advanced AI research evaluation.