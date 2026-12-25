# KnowledgeBench — Transformation Action Plan

> **Document Type:** Master Implementation Roadmap  
> **Status:** Fully Executed & Verified Platform Transformation  
> **Target:** Full Research RAG & Knowledge Intelligence Platform  

---

## Task Status Legend
- `[ ] Not Started`
- `[>] In Progress`
- `[!] Blocked`
- `[x] Completed`
- `[V] Verified`

---

## Phase 0: Planning & Comprehensive Repository Audit

### TASK-0.1: Full Codebase & Architecture Audit
- **Priority:** Critical
- **Dependencies:** None
- **Affected Files:** All existing frontend and backend files
- **Expected Output:** Complete audit cataloging all modules into RETAIN, REFACTOR, REPLACE, REMOVE.
- **Testing Requirements:** Code inspection across all routes, schemas, services, and components.
- **Acceptance Criteria:** `PROJECT_AUDIT.md` produced and approved.
- **Status:** `[V] Verified`

### TASK-0.2: Architectural Redesign & Specification Package
- **Priority:** Critical
- **Dependencies:** TASK-0.1
- **Affected Files:** `PRODUCT_SPECIFICATION.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `FRONTEND_PLAN.md`, `API_DOCUMENTATION.md`
- **Expected Output:** Complete specification suite with 7 Mermaid diagrams, database schemas, and 4-screen frontend design.
- **Testing Requirements:** Validation against Google Open Knowledge Format spec and user requirements.
- **Acceptance Criteria:** All 5 architectural specification documents written and cross-referenced.
- **Status:** `[V] Verified`

---

## Phase 1: Architecture Cleanup & Legacy Pipeline Retirement

### TASK-1.1: Remove Obsolete Three-Pipeline Backend Services
- **Priority:** Critical
- **Dependencies:** Phase 0
- **Affected Files:** `backend/app/services/okf/generator.py`, `backend/app/services/hybrid/generator.py`, `backend/app/api/research.py`
- **Expected Output:** Delete obsolete competing answer generators. Remove tri-pipeline execution logic.
- **Testing Requirements:** Verify no broken imports across the backend codebase.
- **Acceptance Criteria:** Zero references to competing pipeline scores or 3 parallel answer generators.
- **Status:** `[V] Verified`

### TASK-1.2: Remove Obsolete Frontend Pages & Routes
- **Priority:** Critical
- **Dependencies:** TASK-1.1
- **Affected Files:** `frontend/src/pages/ComparisonPage.tsx`, `frontend/src/pages/EvaluationDashboardPage.tsx`, `frontend/src/pages/AutomationCenterPage.tsx`, `frontend/src/pages/MyTopicsPage.tsx`, `frontend/src/App.tsx`, `frontend/src/components/Layout/Sidebar.tsx`
- **Expected Output:** Delete the 4 obsolete page files. Update `App.tsx` routes and `Sidebar.tsx` to exactly 4 primary items: Research, My Library, Knowledge Explorer, History.
- **Testing Requirements:** `npm run build` passes with zero type errors.
- **Acceptance Criteria:** Frontend navigation renders exactly 4 primary tabs; old comparison and automation screens removed.
- **Status:** `[V] Verified`

---

## Phase 2: Database Schema & Alembic Migration

### TASK-2.1: Update SQLAlchemy Models for Persistent Library
- **Priority:** Critical
- **Dependencies:** Phase 1
- **Affected Files:** `backend/app/db/models/library.py`, `backend/app/db/models/okf.py`, `backend/app/db/models/research.py`, `backend/app/db/models/user.py`, `backend/app/db/compat.py`
- **Expected Output:** Implement models: `Collection`, `Document`, `CollectionDocument`, `DocumentChunk`, `OKFConcept`, `OKFRelation`, `ResearchSession`, `ResearchMessage`, `EvaluationRecord`.
- **Testing Requirements:** Python model import and schema metadata check.
- **Acceptance Criteria:** Models match `DATABASE_SCHEMA.md` with proper foreign keys, cascade deletes, and Vector(384) columns with Universal SQLite/PostgreSQL compatibility.
- **Status:** `[V] Verified`

### TASK-2.2: Create and Apply Alembic Migration
- **Priority:** Critical
- **Dependencies:** TASK-2.1
- **Affected Files:** `backend/alembic/versions/006_research_platform_redesign.py`, `backend/app/db/database.py`
- **Expected Output:** Database migration and initialization ensuring all 12 tables exist with universal compatibility.
- **Testing Requirements:** Database table verification and foreign key constraint validation.
- **Acceptance Criteria:** All tables exist in database with correct indexes and schema integrity.
- **Status:** `[V] Verified`

---

## Phase 3: Document Ingestion Engine & Storage

### TASK-3.1: Document Parsing & Text Extraction Service
- **Priority:** Critical
- **Dependencies:** Phase 2
- **Affected Files:** `backend/app/services/ingestion/extractor.py`, `backend/app/services/ingestion/storage.py`
- **Expected Output:** Robust parser handling PDF (via `pypdf`), DOCX (via `python-docx`), and TXT. Extracts text, page numbers, and metadata.
- **Testing Requirements:** Unit test parsing standard PDF, multi-page paper, and plain text.
- **Acceptance Criteria:** Correctly extracts text and page numbers without crashing on malformed files.
- **Status:** `[V] Verified`

### TASK-3.2: Chunking, FastEmbed Embeddings & pgvector Storage
- **Priority:** Critical
- **Dependencies:** TASK-3.1
- **Affected Files:** `backend/app/services/rag/chunker.py`, `backend/app/services/rag/embedder.py`, `backend/app/services/ingestion/pipeline.py`
- **Expected Output:** Semantic chunking preserving page metadata, generating 384-d FastEmbed vectors, and storing chunks in DB.
- **Testing Requirements:** Ingest sample document; verify chunks and embeddings stored in `document_chunks`.
- **Acceptance Criteria:** Chunks indexed in vector store within seconds for multi-page documents.
- **Status:** `[V] Verified`

### TASK-3.3: Documents & Collections REST API Endpoints
- **Priority:** High
- **Dependencies:** TASK-3.2
- **Affected Files:** `backend/app/api/documents.py`, `backend/app/api/collections.py`, `backend/app/main.py`
- **Expected Output:** Implement `POST /api/documents/upload`, `GET /api/documents`, `GET /api/documents/{id}/status`, `DELETE /api/documents/{id}`, `GET /api/collections`, `POST /api/collections`.
- **Testing Requirements:** API integration tests with automated background pipeline.
- **Acceptance Criteria:** Authenticated user can create collection, upload file, and query document status.
- **Status:** `[V] Verified`

---

## Phase 4: Standard RAG Retrieval & Unified Answer Synthesis

### TASK-4.1: Hybrid Retrieval Engine with Collection Scoping
- **Priority:** Critical
- **Dependencies:** Phase 3
- **Affected Files:** `backend/app/services/research/service.py`
- **Expected Output:** Hybrid search combining dense cosine similarity + keyword boost, scoped to specific `collection_id` or all library documents.
- **Testing Requirements:** Query database with question; verify top-K chunks retrieved match ground truth.
- **Acceptance Criteria:** Returns top relevant chunks with similarity scores and page numbers.
- **Status:** `[V] Verified`

### TASK-4.2: Unified Research Answer Generator
- **Priority:** Critical
- **Dependencies:** TASK-4.1
- **Affected Files:** `backend/app/services/research/service.py`, `backend/app/api/research.py`
- **Expected Output:** Single unified synthesis engine calling Groq LLM. Formats structured answer with verified inline citations `[1]`, `[2]`.
- **Testing Requirements:** Test answering questions from ingested papers; verify all citations map to actual chunks.
- **Acceptance Criteria:** Outputs one authoritative cited answer without fabricating citation numbers or authors.
- **Status:** `[V] Verified`

---

## Phase 5: OKF Structured Knowledge Enrichment

### TASK-5.1: Document-Grounded Concept & Relation Extraction
- **Priority:** High
- **Dependencies:** Phase 3
- **Affected Files:** `backend/app/services/okf/extractor.py`, `backend/app/services/okf/validator.py`
- **Expected Output:** Extracts structured concepts (title, type, definition, key facts, limitations) and typed relationships with provenance linking to document chunks. Validates against OKF spec.
- **Testing Requirements:** Test extraction on ingested paper text; verify valid JSON output and relations integrity.
- **Acceptance Criteria:** Stores concepts and relations in database and writes Markdown/YAML bundles to `./okf_bundles/<bundle_id>/`.
- **Status:** `[V] Verified`

### TASK-5.2: Knowledge-Aware Retrieval Enrichment & Graceful Fallback
- **Priority:** Critical
- **Dependencies:** TASK-4.1, TASK-5.1
- **Affected Files:** `backend/app/services/research/service.py`
- **Expected Output:** Enriches retrieved RAG context with connected OKF graph triples when genuinely relevant. If no connections exist, smoothly proceeds with Standard RAG.
- **Testing Requirements:** Test queries with and without relevant knowledge connections; verify zero degradation.
- **Acceptance Criteria:** Cross-document reasoning demonstrated when concepts connect; standard RAG used when sparse.
- **Status:** `[V] Verified`

---

## Phase 6: Frontend Transformation (4 Focused Screens)

### TASK-6.1: Screen 1 — Research Workspace
- **Priority:** Critical
- **Dependencies:** Phase 4, Phase 5
- **Affected Files:** `frontend/src/pages/ResearchPage.tsx`
- **Expected Output:** Rebuilt Research screen: Collection selector, multiline composer, multi-turn conversation thread, verified citation badges, right drawer (Sources, Knowledge, Retrieval Diagnostics).
- **Testing Requirements:** UI interaction tests in browser; verify question submission, answer display, and citation clicks.
- **Acceptance Criteria:** Clean single-answer display with clickable citation pills opening the exact passage excerpt.
- **Status:** `[V] Verified`

### TASK-6.2: Screen 2 — My Library
- **Priority:** Critical
- **Dependencies:** Phase 3
- **Affected Files:** `frontend/src/pages/LibraryPage.tsx`
- **Expected Output:** Full My Library screen with 3 internal tabs: Documents (upload drag-and-drop & status badges), Discover Papers (arXiv search & import), Collections (manage folders).
- **Testing Requirements:** Test file upload flow and collection management.
- **Acceptance Criteria:** Users can upload PDFs, watch real-time processing badges, and organize papers into collections.
- **Status:** `[V] Verified`

### TASK-6.3: Screen 3 — Knowledge Explorer
- **Priority:** High
- **Dependencies:** Phase 5
- **Affected Files:** `frontend/src/pages/KnowledgeExplorerPage.tsx`
- **Expected Output:** 3 internal views: Knowledge Graph (SVG network with zoom/pan/filter), Concepts Catalog (searchable list), Knowledge Files (OKF YAML/Markdown inspector with Git commit SHA).
- **Testing Requirements:** Test graph rendering, node selection, and OKF file inspection.
- **Acceptance Criteria:** Interactive graph renders concepts and typed edges; clicking node reveals definition and evidence.
- **Status:** `[V] Verified`

### TASK-6.4: Screen 4 — Research History & Sessions
- **Priority:** Medium
- **Dependencies:** Phase 4
- **Affected Files:** `frontend/src/pages/ResearchHistoryPage.tsx`
- **Expected Output:** Past conversations timeline with search, collection filter, "Reopen Session" action, and export to Markdown.
- **Testing Requirements:** Verify reopening conversation restores the full thread into the Research workspace.
- **Acceptance Criteria:** Historical sessions display with accurate timestamps, citation counts, and export buttons.
- **Status:** `[V] Verified`

### TASK-6.5: Header Background Processing Indicator
- **Priority:** Medium
- **Dependencies:** Phase 3
- **Affected Files:** `frontend/src/components/Layout/TopHeader.tsx`
- **Expected Output:** Compact status indicator pill in header showing idle/processing states and active ingestion jobs.
- **Testing Requirements:** Header navigation and status badge rendered consistently.
- **Acceptance Criteria:** Discreet, non-intrusive progress updates for background document ingestion.
- **Status:** `[V] Verified`

---

## Phase 7: Discovery & arXiv Academic Integration

### TASK-7.1: arXiv Search & Paper Importer
- **Priority:** High
- **Dependencies:** Phase 3
- **Affected Files:** `backend/app/api/discovery.py`, `frontend/src/api/discovery.ts`, `frontend/src/pages/LibraryPage.tsx`
- **Expected Output:** Search arXiv API by topic/title, preview abstracts, and import selected papers directly into the active collection with automated chunking and vector indexing.
- **Testing Requirements:** Search arXiv query (e.g. "Graph RAG"); click import; verify paper appears in My Library.
- **Acceptance Criteria:** Discovered papers seamlessly enter the same indexing pipeline as uploaded files.
- **Status:** `[V] Verified`

---

## Phase 8: History, Multi-Turn Conversation & Session Persistence

### TASK-8.1: Multi-Turn Conversation Threading
- **Priority:** High
- **Dependencies:** Phase 4, Phase 6
- **Affected Files:** `backend/app/api/research.py`, `backend/app/db/models/research.py`, `frontend/src/pages/ResearchPage.tsx`
- **Expected Output:** Follow-up questions maintain session context. Previous answers remain in view without disappearing.
- **Testing Requirements:** Ask question 1, then follow-up question 2; verify conversation history is preserved in DB and UI.
- **Acceptance Criteria:** Persistent research sessions with full conversation history and export capability.
- **Status:** `[V] Verified`

---

## Phase 9: Evaluation & Retrieval Diagnostics

### TASK-9.1: Internal Retrieval Diagnostics & Evidence Scoring
- **Priority:** Medium
- **Dependencies:** Phase 4, Phase 5
- **Affected Files:** `backend/app/services/research/service.py`, `frontend/src/pages/ResearchPage.tsx`
- **Expected Output:** Measure retrieval precision, citation coverage, latency, and whether OKF enriched the query. Expose in the Research right drawer under "Diagnostics".
- **Testing Requirements:** Submit research query and verify real metrics populate the Retrieval Details drawer tab.
- **Acceptance Criteria:** Transparent, user-facing retrieval diagnostics with zero fabricated numbers.
- **Status:** `[V] Verified`

---

## Phase 10: Verification, Testing & QA

### TASK-10.1: Backend Automated Test Suite
- **Priority:** Critical
- **Dependencies:** Phases 1–9
- **Affected Files:** `backend/tests/test_v2_platform.py`
- **Expected Output:** Comprehensive test suite covering user auth, collection creation, document upload, chunking, FastEmbed vector embeddings, Groq LLM synthesis, citation grounding, and session storage.
- **Testing Requirements:** `python -m pytest tests/test_v2_platform.py -v` passing 100%.
- **Acceptance Criteria:** All tests pass with zero failures.
- **Status:** `[V] Verified`

### TASK-10.2: Frontend Build Validation & End-to-End Verification
- **Priority:** Critical
- **Dependencies:** Phases 1–9
- **Affected Files:** `frontend/`
- **Expected Output:** Complete TypeScript compilation and Vite production build check.
- **Testing Requirements:** `npm run build` succeeds with 0 errors.
- **Acceptance Criteria:** Clean build, responsive layout, smooth Framer Motion transitions, fully working end-to-end workflow.
- **Status:** `[V] Verified`
