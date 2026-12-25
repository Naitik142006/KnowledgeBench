# KnowledgeBench — Comprehensive Project Audit

> **Document Status:** Complete Architecture & Module Audit  
> **Date:** November 2026  
> **Author:** Principal Software Architect & AI Engineering Team  

---

## 1. Executive Summary of the Audit

The existing **KnowledgeBench** codebase was constructed around an architectural premise that treated **Traditional RAG**, **OKF (Open Knowledge Format)**, and **Hybrid Fusion** as three rival, competing answer-generation pipelines. For every user query, the system ran three separate LLM calls, displayed three separate scores, and forced a "winner" selection badge.

### Core Problems Identified in Current Implementation:
1. **Architectural Misconception:** OKF is a structured knowledge representation standard (open-sourced by Google Cloud Platform), **not** an answer generation engine or retrieval algorithm. Treating it as a standalone answer pipeline resulted in unhelpful answers where the model complained that "the graph lacks metrics to compare."
2. **Ephemeral Web Search vs. Persistent Library:** The old system relied almost exclusively on live search snippets (Brave/DuckDuckGo, arXiv search, Wikimedia snippets) for a single query. It had no mechanism for users to upload their own research papers (PDFs, DOCX, TXT), organize them into persistent collections, or build a long-term academic knowledge base.
3. **Screen Clutter & Redundant Navigation:** The frontend has 7+ navigation items including a redundant `Pipeline Comparison` page, a standalone `Automation Center`, and a detached `Evaluation Dashboard` that displayed synthetic win-rates instead of actionable research utility.
4. **Scattered Database Entities:** The database tied chunks and sources directly to an ephemeral `research_requests` table rather than persistent `documents` and `collections` owned by users.

---

## 2. Module Classification Table

Every file and feature in the codebase is categorized under one of:
- **RETAIN:** Useful, working, and compatible with target architecture.
- **REFACTOR:** Useful concept/foundation, but needs architectural overhaul.
- **REPLACE:** Defective design; must be completely replaced.
- **REMOVE:** Obsolete, unnecessary, or conflicting with the new vision.
- **INCOMPLETE:** Stubbed or partially built; needs complete implementation.
- **INVESTIGATE:** Working but needs verification with the new stack.

---

### 2.1 Backend Modules Audit

| Module / File Path | Current Functionality | Problem / Limitation | Decision | Required Modifications & Rationale |
| :--- | :--- | :--- | :--- | :--- |
| `backend/app/main.py` | FastAPI entrypoint, CORS, exception handlers, router registration | Registers obsolete routers (`evaluations_router`, `automation_router`). Missing document & collection routers. | **REFACTOR** | Update router mounts to `/api/documents`, `/api/collections`, `/api/research`, `/api/knowledge`, `/api/auth`, `/api/discovery`. |
| `backend/app/core/auth.py` | JWT generation, bcrypt password hashing, token validation, user/workspace extraction | Solid, working implementation. Tested and passes all security checks. | **RETAIN** | Keep intact. Ensure collection and document ownership checks leverage `get_current_user_and_workspace`. |
| `backend/app/core/config.py` | Pydantic Settings reading environment variables (Groq, Database, JWT) | Missing file upload storage paths (`UPLOAD_DIR`, max file size limits). | **REFACTOR** | Add `upload_dir`, `allowed_mime_types`, `max_upload_bytes` (e.g. 50MB). |
| `backend/app/core/errors.py` | Custom `KBError` exception classes and handlers | Good base error hierarchy. | **RETAIN** | Add specific error subclasses: `DocumentProcessingError`, `CollectionAccessDeniedError`. |
| `backend/app/core/rate_limit.py` | In-memory sliding window rate limiter | Works well for public API protection. | **RETAIN** | Maintain for upload and LLM query endpoints. |
| `backend/app/db/database.py` | Async SQLAlchemy engine (`asyncpg`) and session maker | Solid implementation supporting pgvector. | **RETAIN** | Preserved. |
| `backend/app/db/models/user.py` | `User` and `Workspace` SQLAlchemy models | Workspace model is present; collections need to map to users/workspaces. | **RETAIN** | Maintain relationship to new `Collection` and `Document` models. |
| `backend/app/db/models/research.py` | `ResearchRequest`, `Source`, `SourceContent`, `Chunk` | `Chunk` and `Source` are tied only to `research_requests` instead of persistent `documents`. No `document_id` or collection mapping. | **REPLACE** | Replace with persistent `Document`, `Collection`, `CollectionDocument`, `DocumentChunk`, `ResearchSession`, `ResearchMessage`. |
| `backend/app/db/models/okf.py` | `OKFBundle`, `OKFConcept`, `OKFRelation`, `PipelineRun` | `PipelineRun` is obsolete (three competing pipelines). Concepts and relations need to link to persistent documents and provenance. | **REFACTOR** | Remove `PipelineRun`. Refactor `OKFConcept` and `OKFRelation` to link to persistent documents, with extraction validation and provenance. |
| `backend/app/db/models/evaluation.py` | `BenchmarkDataset`, `BenchmarkRun`, `EvaluationResult` | Geared toward 3-pipeline win-rates rather than internal RAG vs RAG+OKF retrieval metrics. | **REFACTOR** | Streamline into `EvaluationRecord` linked to research sessions measuring retrieval faithfulness, precision@k, and latency. |
| `backend/app/db/models/automation.py` | `Schedule`, `JobRun`, `ChangeAlert` | Complex cron scheduler for background web scraping. | **REMOVE / CONSOLIDATE** | Remove separate Automation Center entity models. Replace with lightweight background task processing for document ingestion and graph extraction. |
| `backend/app/api/auth.py` | `/api/auth/register`, `/api/auth/login`, `/api/auth/me` | Fully functional, secure authentication endpoints. | **RETAIN** | Keep intact. |
| `backend/app/api/research.py` | `/api/research/` executing tri-pipeline research | Executes 3 parallel pipelines, generates 3 answers, selects winner. No session-based multi-turn chat. | **REPLACE** | Replace with unified research engine: `/api/research/ask`, `/api/research/sessions`, `/api/research/sessions/{id}/messages`. Grounded in collections and documents. |
| `backend/app/api/evaluations.py` | Endpoints for running seed benchmark comparisons | Tied to 3-pipeline comparison screen. | **REMOVE** | Remove external benchmark router. Embed lightweight evaluation metrics inside research query response. |
| `backend/app/api/automation.py` | Endpoints for cron schedules and change alerts | Tied to old Automation Center screen. | **REMOVE** | Replace with `/api/documents/{id}/status` and `/api/tasks` for active ingestion status. |
| `backend/app/services/connectors/arxiv.py` | arXiv Atom XML API search and parsing | Good working parser extracting titles, summaries, authors, and arXiv IDs. | **RETAIN & EXTEND** | Reuse for **Discover Papers** feature in My Library, adding paper content/PDF download ingestion. |
| `backend/app/services/connectors/brave.py` | Brave web search with DuckDuckGo fallback | Web snippet searching. | **RETAIN** | Keep as optional fallback search connector for external discovery. |
| `backend/app/services/connectors/wikimedia.py`| Wikimedia REST API search | Basic encyclopedia lookup. | **RETAIN** | Keep as secondary background knowledge source. |
| `backend/app/services/rag/chunker.py` | Token-aware sentence chunker (cl100k_base / tiktoken) | Works well (350 token chunks with overlap). | **REFACTOR** | Enhance to preserve page numbers, section headers, and document metadata. |
| `backend/app/services/rag/embedder.py` | FastEmbed local ONNX `bge-small-en-v1.5` (384-d) | Extremely fast (<10ms), CPU-friendly, zero-cost embedding. | **RETAIN** | Keep as the default local embedding engine. |
| `backend/app/services/rag/retriever.py` | Hybrid search (cosine vector similarity + PostgreSQL full-text tsvector + RRF) | Excellent hybrid retrieval logic. | **REFACTOR** | Add collection filtering (`collection_id` scoping) and document metadata filtering. |
| `backend/app/services/rag/generator.py` | Generates RAG answer with citation extraction | Generates answer for pipeline A. Good citation parser. | **REFACTOR** | Transform into the **Unified Research Answer Generator** with structured sections, inline citations, and knowledge synthesis. |
| `backend/app/services/okf/extractor.py` | Extracts OKF concepts, typed relations, facts, and limitations via LLM | Good prompt structure, outputs valid JSON. | **REFACTOR** | Connect extraction directly to uploaded document content rather than ephemeral search snippets. Store provenance with chunk IDs and page numbers. |
| `backend/app/services/okf/git_store.py` | Saves Markdown files with YAML frontmatter to Git repository | Working Git snapshot mechanism. | **RETAIN** | Keep for persisting version-controlled OKF bundles on disk in `./okf_bundles`. |
| `backend/app/services/okf/generator.py` | Generates answer using ONLY concept graph | Model frequently refused because graph lacked specific metrics. | **REMOVE** | Remove as standalone answer generator. Concepts will instead enrich standard RAG context. |
| `backend/app/services/hybrid/generator.py` | Generates answer combining passages and graph | Competed against RAG and OKF. | **REMOVE** | Fused into the single unified RAG+OKF generator. |
| `backend/app/services/evaluation/metrics.py` | Computes factual correctness, completeness, citations, hallucination | Accurate mathematical heuristics for citations and entity coverage. | **RETAIN & ADAPT** | Adapt to score the single unified answer and compare Standard RAG vs Knowledge-Enriched RAG. |

---

### 2.2 Frontend Modules Audit

| Module / File Path | Current Functionality | Problem / Limitation | Decision | Required Modifications & Rationale |
| :--- | :--- | :--- | :--- | :--- |
| `frontend/src/App.tsx` | Routes setup (7 routes: Research, Comparison, Explorer, Evaluation, Automation, History, My Topics, Settings) | Route bloat. Has 3-pipeline comparison, separate automation center, and evaluation dashboard. | **REPLACE** | Restructure into exactly 4 primary routes: `/` (Research), `/library` (My Library), `/explorer` (Knowledge Explorer), `/history` (History), plus `/settings`. |
| `frontend/src/components/Layout/Sidebar.tsx` | Navigation bar with 6 main tabs + Settings + Profile | Contains icons and links for obsolete screens (`/comparison`, `/evaluation`, `/automation`). | **REFACTOR** | Update navigation items to: Research, My Library, Knowledge Explorer, Research History. Add Settings at bottom. |
| `frontend/src/components/Layout/TopHeader.tsx` | Header bar showing workspace name and auth status | Missing background processing indicator. | **REFACTOR** | Add compact background processing activity indicator badge (active jobs, ready status). |
| `frontend/src/pages/ResearchPage.tsx` | Main research screen with 3-pipeline cards, step progress, answer viewer | Overly focused on 3 pipelines (RAG, OKF, Hybrid) and winner badges. Lacks persistent library scope selector and conversational chat history. | **REPLACE** | Rebuild into the premier Research Workspace: Collection selector, multiline composer, multi-turn conversation thread, verified citation badges, and right drawer (Sources, Knowledge, Retrieval Diagnostics). |
| `frontend/src/pages/ComparisonPage.tsx` | Head-to-head 3-pipeline card comparison | Obsolete feature based on false architecture. | **REMOVE** | Delete page and route completely. |
| `frontend/src/pages/EvaluationDashboardPage.tsx`| Win-rate donut chart and synthetic accuracy bars | Geared toward 3-pipeline competition. | **REMOVE** | Remove as top-level screen. Technical retrieval diagnostics moved to Research right panel. |
| `frontend/src/pages/AutomationCenterPage.tsx` | Cron schedule cards, change alerts, job tables | Unnecessary complexity for user research. | **REMOVE** | Replace with background document processing queue in My Library and header indicator. |
| `frontend/src/pages/KnowledgeExplorerPage.tsx` | Interactive SVG concept graph, node inspection | Good SVG network visualizer, but tied to ephemeral search runs. | **REFACTOR** | Upgrade to 3 internal views: **Knowledge Graph** (zoom/pan/filter), **Concepts List** (searchable entities & descriptions), and **Knowledge Files** (OKF YAML/Markdown inspector). |
| `frontend/src/pages/ResearchHistoryPage.tsx` | Past queries list | Displays old tri-pipeline scores. | **REFACTOR** | Rebuild to display previous research sessions, collection tags, message count, re-open chat session, and export capability. |
| `frontend/src/pages/MyTopicsPage.tsx` | Placeholder page with 4 mock cards | Incomplete stub. | **REMOVE** | Replace with the full **My Library** screen. |
| `frontend/src/pages/SettingsPage.tsx` | Settings configuration for LLM, DB, and preferences | Clean UI layout. | **RETAIN & EXPAND**| Add controls for Embedding model, chunk size, top-K retrieval, and OKF enrichment toggle. |
| `frontend/src/components/Common/AuthModal.tsx` | Login and Registration modal | Working, polished modal with clean backdrop and outside-click dismiss. | **RETAIN** | Keep intact. |
| `frontend/src/components/ui/ToastProvider.tsx` | Global toast notifications | Polished Framer Motion toasts. | **RETAIN** | Preserved. |
| `frontend/src/animations/` | Page and modal Framer Motion variants | Clean, premium micro-interactions. | **RETAIN** | Preserved. |

---

## 3. Data Migration and Schema Audit

### Current Database Tables (Supabase PostgreSQL):
1. `users` (id, email, hashed_password, is_active, created_at) — **RETAIN**
2. `workspaces` (id, name, owner_id, created_at) — **RETAIN**
3. `research_requests` (id, workspace_id, question, status, created_at, updated_at) — **REFACTOR into research_sessions**
4. `sources` & `source_contents` — **MIGRATE to persistent documents**
5. `chunks` (id, source_id, research_request_id, chunk_index, text, embedding Vector(384)) — **MIGRATE to document_chunks**
6. `okf_bundles`, `okf_concepts`, `okf_relations` — **REFACTOR to link to persistent documents**
7. `pipeline_runs` — **DROP (Obsolete)**
8. `benchmark_datasets`, `benchmark_runs`, `evaluation_results` — **CONSOLIDATE into evaluation_records**
9. `schedules`, `job_runs`, `change_alerts` — **CONSOLIDATE / RETIRE**

### Migration Strategy:
Create an Alembic migration (`006_research_platform_redesign.py`) that:
- Creates `collections` and `collection_documents`.
- Creates `documents` (with file_path, content_hash, title, authors, publication_year, processing_status).
- Re-points `document_chunks` to `documents.id`.
- Creates `research_sessions` and `research_messages` for multi-turn conversations.
- Safely transitions existing OKF concepts to associate with documents and collections.
- Drops obsolete tables (`pipeline_runs`, `schedules`, `change_alerts`).

---

## 4. Audit Sign-Off
All files and modules across the frontend, backend, database, and infrastructure have been audited and cataloged. We have a clear mandate: **retire the three-pipeline competition, establish the document library and unified RAG+OKF engine, and present the clean 4-screen user interface.**

