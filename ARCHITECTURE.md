# KnowledgeBench — System Architecture & Technical Design

> **Architecture Style:** Modular Asynchronous Monolith  
> **Backend:** FastAPI (Python 3.11/3.13) | **Frontend:** React 19 + TypeScript + Vite (`React.lazy` code-split)  
> **Database:** PostgreSQL 15+ with `pgvector` (SQLite hybrid fallback for local dev/tests)  
> **Embeddings:** Local FastEmbed ONNX (`BAAI/bge-small-en-v1.5`, 384-d) | **LLM:** Shared OpenAI-compatible router (`LLM_MODEL` + separate `OKF_MODEL` + automatic `429`/`5xx` fallback)  
> **Queue & Rate Limit:** Celery + Redis (automatic `BackgroundTasks` / in-memory fallback locally)

---

## 1. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Client["Frontend (React 19 + Vite + TS)"]
        Research["Research (/) — Chat, Suggestions, Sources & Connections"]
        Library["My Library (/library) — Upload, arXiv Full-PDF, Collections"]
        Explorer["Knowledge Explorer (/explorer) — Curved SVG Graph & Concepts"]
        History["Research History (/history) — Saved Sessions & Export"]
        Settings["Settings (/settings) — Account & Workspace"]
        Header["Header — Ingestion Activity Pill & Auth"]
    end

    subgraph API["FastAPI REST API (/api)"]
        Health["/health, /health/ready"]
        Auth["/auth (JWT + bcrypt)"]
        Cols["/collections (CRUD)"]
        Docs["/documents (Upload, Status, Reprocess, Delete)"]
        Disc["/discovery/arxiv (Search & Full-PDF Import)"]
        Res["/research (Suggestions, Ask, Sessions)"]
        Know["/knowledge (Graph, Concepts, Files)"]
        Eval["/evaluation/benchmark"]
    end

    subgraph Services["Modular Services"]
        Extract["Extractor (PDF, reading-order DOCX, sectioned TXT)"]
        Chunk["Token Chunker (tiktoken 350 / 50 overlap)"]
        Embed["FastEmbed ONNX (bge-small-en-v1.5, 384-d)"]
        Hybrid["Hybrid Search (pgvector + FTS + RRF + Jaccard dedup)"]
        Gate["Intent Gate (V3 zero-LLM query-intent diversity)"]
        OKF["OKF Extractor, Validator, Provenance Resolver & Cross-Doc Linker"]
        Synth["Unified Synthesis (multi-turn memory, inline [N] citations)"]
    end

    subgraph Storage["Persistence"]
        DB[("PostgreSQL + pgvector (or SQLite locally)")]
        Files["StorageBackend (./uploads/storage/)"]
        Bundles["Local OKF Bundles (./okf_bundles/)"]
        Redis["Redis (Celery Broker + Sliding-Window Rate Limiter)"]
    end

    Client <--> API
    API --> Services
    Services --> Storage
```

---

## 2. Document Ingestion Pipeline

Supports user-uploaded **`.pdf`, `.docx`, `.txt`** (up to `MAX_UPLOAD_SIZE_MB=20`, allowlist + magic-byte validation + UUID filenames) and **arXiv imports** (downloads real full PDF via SSRF-safe ID regex with streaming size cap; honestly falls back to `abstract_only` if PDF is unavailable):

1. Compute SHA-256 content hash (and check `source_identifier` for arXiv) to prevent duplicates.
2. Extract text page-by-page:
   - **PDF:** `pypdf` with encrypted & scanned/image-only detection.
   - **DOCX:** XML body iteration preserving true reading order (tables interleaved with paragraphs), Word page breaks, and deduplicated merged cells.
   - **TXT:** UTF-8/`latin-1` fallback split on form-feed (`\f`) or ~3,000-char paragraph sections.
3. Chunk into 350-token segments (50-token overlap) retaining `page_number`.
4. Compute 384-d embeddings via FastEmbed ONNX (`run_in_executor`).
5. Run section-based OKF concept & relation extraction (default 3 evenly sampled full-span sections via `OKF_MAX_SECTIONS`, `okf_max_tokens=750`, fast fail on HTTP 429), validate kebab-case IDs/edges/lexical grounding (`validator.py`, incl. `isinstance(..., dict)` guards), resolve verified chunk-level provenance (`provenance.py`), embed concepts, and run idempotent cross-document concept linking (`linker.py`) across the owner's library. Failures in OKF extraction **never block** standard RAG indexing.
6. On reprocess, stale concepts for that document are replaced atomically only after new extraction succeeds.

---

## 3. Unified Retrieval & Enrichment Architecture

KnowledgeBench uses **one unified pipeline** — OKF enriches Hybrid RAG additively and never replaces or competes with it:

```mermaid
flowchart TD
    Q([User Question + Scope]) --> EmbedQ["Embed Query (FastEmbed 384-d)"]
    EmbedQ --> Vec["Vector Cosine Search (top 24)"]
    Q --> Kw["Keyword FTS / TF Coverage Search (top 24)"]
    Vec --> RRF["Reciprocal Rank Fusion (k=60) + Rerank + Jaccard Dedup"]
    Kw --> RRF
    RRF --> TopK["Top 10 Evidence Chunks"]

    EmbedQ --> Match{"Concept Match Gate:\ncosine >= 0.80 OR (cosine >= 0.72 AND lex >= 0.30)"}
    Match -- No --> Pure["Standard Hybrid RAG Context Only"]
    Match -- Yes --> Expand["Traverse Intra- & Cross-Doc Relations\n+ Verified Provenance Chunks (sim >= 0.65, max 3)"]
    Expand --> Gate{"V3 Intent Gate (auto):\ncomparative / multi-paper / cross-doc OKF?"}
    Gate -- Yes --> Div["Per-Doc Diversity Rerank\n(max_per_doc=3, penalty=0.08)"]
    Gate -- No --> Enriched["RAG Passages + Validated OKF Triples"]
    Div --> Enriched

    TopK --> Synth["Groq LLM Synthesis (last 6 turns, max_tokens=850)"]
    Pure --> Synth
    Enriched --> Synth
    Synth --> Verify["Strip Ungrounded [N] Citations & Return 900-char Excerpts"]
```

- **Prompt-injection defense:** All retrieved text, OKF triples, and rolling conversation summaries are wrapped inside `<source_evidence>` / `<okf_knowledge>` / `<earlier_conversation_summary>` delimiters and explicitly treated as untrusted reference data.
- **Long-chat memory:** Keeps the last `SESSION_SUMMARY_WINDOW=6` messages verbatim (clipped to `1,200` chars) and incrementally summarizes older turns once `SESSION_SUMMARY_TRIGGER=4` accumulate, using the fast background `OKF_MODEL` (`SESSION_SUMMARY_MAX_TOKENS=300`, failure-isolated).
- **Honest optional discovery:** If `< 2` library passages are retrieved and `enable_web_discovery=true`, public arXiv abstracts supplement the evidence pool.

---

## 4. Security & Multi-Tenancy

- Strict JWT auth (`HS256`, bcrypt password hashes) on all private routes; `401` on invalid/missing token.
- Production startup guard rejects empty, placeholder, or `< 32`-char `SECRET_KEY`.
- Every collection, document, session, concept, relation, and suggestion query is strictly scoped to `user_id` / `owner_id`.
- `GET /api/research/suggestions` uses optional auth: signed-out visitors only ever receive public cached trending arXiv topics.
- Redis-backed sliding-window rate limiter in production / Celery mode, falling back cleanly to in-memory locally.
