# KnowledgeBench — API Reference

> **Base URL:** `/api`  
> **Auth:** `Authorization: Bearer <jwt_token>` (strictly required on all routes except `/health*`, `/auth/register`, `/auth/login`, and optional-auth `/research/suggestions`)

---

## Health

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Fast liveness check (`{"status": "ok", "service": "knowledgebench-api"}`) |
| `GET` | `/api/health/ready` | Readiness check verifying DB connectivity, dialect, and worker mode (`celery` vs `background_tasks`) |

---

## Authentication (`/api/auth`)

| Method | Endpoint | Request | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | `{ email, password, workspace_name? }` | Creates user + workspace, returns JWT + profile |
| `POST` | `/api/auth/login` | `{ email, password }` | Verifies credentials, returns JWT + profile |
| `GET` | `/api/auth/me` | — | Returns current user/workspace + refreshed token |

---

## Collections (`/api/collections`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/collections` | List user's collections with live `document_count` |
| `POST` | `/api/collections` | Create collection (`{ name, description? }`) |
| `PATCH` | `/api/collections/{id}` | Update collection name/description |
| `DELETE` | `/api/collections/{id}` | Delete collection (keeps documents in library) |

---

## Documents (`/api/documents`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/documents/upload` | Multipart upload (`.pdf`, `.docx`, `.txt`, max `MAX_UPLOAD_SIZE_MB=20`, magic-byte check, SHA-256 dedup). Returns `202` `DocumentStatusResponse`. |
| `GET` | `/api/documents` | List user's documents (optional `collection_id`, `status_filter`). Includes `content_scope` (`"full_text"` \| `"abstract_only"`). |
| `GET` | `/api/documents/{id}/status` | Processing stage, `progress_pct`, `chunk_count`, `error_message` |
| `POST` | `/api/documents/{id}/reprocess` | Re-run extraction, chunking, embedding & OKF extraction |
| `DELETE` | `/api/documents/{id}` | Delete document, chunks, concepts, and stored file |

---

## arXiv Discovery (`/api/discovery`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/discovery/arxiv/search` | Query arXiv API (`query`, `max_results=1..25`) |
| `POST` | `/api/discovery/arxiv/import` | Import `{ arxiv_id, title, authors, abstract, collection_id?, fetch_full_pdf=true }`. Downloads full PDF when available; honestly falls back to `abstract_only`. Deduplicates by `arxiv:<id>` and PDF hash. |

---

## Research (`/api/research`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/research/suggestions` | Optional auth. Query params: `collection_id?`, `mode=auto\|library\|trending`, `refresh=false`. Guests receive only public trending arXiv topics; authenticated users default to library-grounded questions. Returns `{ mode, has_library_suggestions, items[] }`. |
| `POST` | `/api/research/ask` | `{ question, collection_id?, session_id?, enable_web_discovery=false }`. Runs hybrid RAG + precision-gated OKF enrichment + rolling summary + last 6 turns. Returns `{ session_id, message_id, answer, citations[], conversation_summary?, knowledge_enrichment, diagnostics }`. |
| `GET` | `/api/research/sessions` | List user's research sessions with previews, citation counts, and `has_summary` flag |
| `GET` | `/api/research/sessions/{id}` | Fetch full multi-turn conversation, citations, and `conversation_summary` |
| `DELETE` | `/api/research/sessions/{id}` | Delete research session (`204`) |

---

## Knowledge Explorer (`/api/knowledge`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/knowledge/graph` | User-scoped nodes & edges (`collection_id?`) |
| `GET` | `/api/knowledge/concepts` | User-scoped concepts catalog with `markdown_content`, `key_facts`, `limitations`, provenance |
| `GET` | `/api/knowledge/files` | User-scoped generated OKF bundle metadata |

---

## Evaluation (`/api/evaluation`)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/evaluation/benchmark` | Runs `compare_rag_vs_okf()` across supplied `{ cases: [{ question, relevant_document_ids }], collection_id?, k=5 }` returning real Precision@K, Recall@K, MRR, and latency comparisons |
