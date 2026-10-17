# KnowledgeBench Architecture

## 1. System Overview
KnowledgeBench is an AI research and knowledge-evaluation platform that runs user research queries concurrently through three distinct knowledge architectures:
1. **Traditional RAG**: Vector and keyword chunk retrieval from fresh web/scientific documents.
2. **OKF-based answering**: Structured, schema-validated Open Knowledge Format concept generation and graph traversal.
3. **Hybrid RAG + OKF**: Fused retrieval over both structured concept units and raw source passages.

An automated, multi-metric evaluation engine scores all three answers and selects the best-supported final answer with inline citations, abstaining gracefully when evidence is insufficient.

---

## 2. Stack Decisions & Technical Rationale

| Layer | Technology | Rationale |
|---|---|---|
| **Frontend** | React 18 + TypeScript + Vite | Fast Hot Module Replacement (HMR), strict type safety, zero-bundle bloat, broad component ecosystem. |
| **Styling** | Vanilla CSS + CSS custom properties | Zero extra dependencies, full control over theme tokens, frictionless dark-mode design system. |
| **Backend** | FastAPI (Python 3.11) | High-performance asynchronous runtime, automatic OpenAPI documentation, strict Pydantic v2 validation. |
| **Database** | PostgreSQL 15 + pgvector extension | Unified relational storage, ACID transactions, and native vector cosine/L2 similarity indexing in one engine. |
| **Full-text Search** | PostgreSQL `tsvector` / `tsquery` | High-quality lexical English retrieval without maintaining an auxiliary Elasticsearch/Meilisearch cluster. |
| **Cache & Broker** | Redis 7 | Industry-standard message broker for Celery and high-throughput cache for rate limits and source content. |
| **Background Jobs** | Celery 5 + celery-beat | Battle-tested task queue supporting cron schedules, incremental source updates, and automatic retries. |
| **Embeddings** | OpenAI `text-embedding-3-small` | Highly cost-efficient ($0.02/1M tokens), 1536 dimensions, robust semantic separation. |
| **LLM** | OpenAI `gpt-4o-mini` (default) | Fast, highly accurate, cost-controlled, swappable behind an abstract LLMProvider adapter. |
| **OKF Versioning** | Git (GitPython / dulwich) | Native version control system for immutable bundle snapshots, diffs, and historical provenance tracking. |
| **Containerization**| Docker + Docker Compose | Deterministic, reproducible local development and production environments across OS platforms. |

---

## 3. Directory Layout (Target)

```
knowledgebench/
├── backend/
│   ├── app/
│   │   ├── api/              # FastAPI routers (health, research, okf, eval, schedules, auth)
│   │   ├── core/             # Settings, security, logging, safety/SSRF filters
│   │   ├── db/               # SQLAlchemy async engine, models, Alembic migrations
│   │   ├── services/         # Business logic
│   │   │   ├── connectors/   # Brave Search, arXiv, Wikimedia adapters
│   │   │   ├── rag/          # Token chunking, embedding, hybrid pgvector retrieval
│   │   │   ├── okf/          # OKF schema generation, validation, Git versioning
│   │   │   ├── hybrid/       # Joint concept + passage retrieval and synthesis
│   │   │   ├── evaluation/   # Deterministic & LLM-judge metrics, winner selection
│   │   │   └── scheduler/    # Incremental update logic and Celery task bindings
│   │   ├── schemas/          # Pydantic request/response schemas
│   │   └── workers/          # Celery app and registered tasks
│   ├── tests/
│   │   ├── unit/             # Chunker, normalizer, OKF validator, metrics tests
│   │   ├── integration/      # Pipeline, connector mocks, database persistence
│   │   └── evaluation/       # Benchmark suite and selection tests
│   ├── alembic/              # Database migration scripts
│   ├── requirements.txt      # Python dependencies
│   └── Dockerfile            # Backend container configuration
├── frontend/
│   ├── src/
│   │   ├── components/       # Layout, pipeline cards, source cards, graphs
│   │   ├── pages/            # 6 core application views
│   │   ├── hooks/            # Data-fetching & state hooks
│   │   ├── api/              # Typed Axios client & API endpoints
│   │   ├── store/            # Lightweight Zustand stores
│   │   └── styles/           # CSS tokens, reset, typography, themes
│   ├── index.html            # Entry HTML
│   ├── vite.config.ts        # Vite configuration
│   └── Dockerfile            # Frontend container configuration
├── okf_bundles/              # Git-versioned OKF concept files
├── benchmark/                # Versioned benchmark datasets (JSONL)
├── docs/                     # Specifications, checklists, architecture docs
├── docker-compose.yml        # Development services (Postgres+pgvector, Redis, API, Worker, UI)
├── .env.example              # Environment variables template
└── README.md                 # Primary project guide
```
