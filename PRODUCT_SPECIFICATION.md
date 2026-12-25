# KnowledgeBench — Product Specification

> **Product Category:** Research RAG & Knowledge Intelligence Platform  
> **Status:** Final Target Specification  
> **Date:** November 2026  

---

## 1. Product Vision & Statement

### Vision
**KnowledgeBench** transforms isolated research papers and academic documents into an interconnected, persistent knowledge intelligence base. It empowers researchers, engineers, and students to ask complex technical questions across document collections and receive reliable, evidence-backed answers grounded in verifiable citations.

### Core Distinguishing Capability
Unlike conventional RAG systems that treat documents merely as disconnected text fragments, KnowledgeBench layers an **Open Knowledge Format (OKF)** semantic graph on top of document chunks. When a user asks a question:
1. Standard hybrid retrieval retrieves top evidence passages.
2. The OKF knowledge layer discovers conceptual relationships (`relates_to`, `depends_on`, `contradicts`, `subconcept_of`) spanning across multiple papers.
3. Relevant connections enrich the context window to enable multi-hop reasoning.
4. If no valid concept connections exist, the system gracefully continues using high-precision Standard RAG without degradation.
5. The system produces **one authoritative, citation-backed answer**.

---

## 2. Target Users & Core Problems

### Target User Personas
- **Academic Researchers & PhD Scholars:** Synthesizing literature reviews across dozens of arXiv preprints and conference proceedings.
- **AI/ML Engineers:** Comparing model architectures, optimization algorithms, and benchmark trade-offs across papers.
- **University Students:** Preparing thesis literature, finding exact definitions, and tracing claims to page numbers.
- **R&D Professionals:** Managing corporate whitepapers, patents, and technical specifications.

### Core User Pain Points
1. **Scattered Evidence:** Reading 20 papers sequentially to find where two authors disagree or build upon each other is time-prohibitive.
2. **Blind Chunking in Traditional RAG:** Standard vector search splits text arbitrarily into 500-word pieces, losing long-range context and cross-paper entity relationships.
3. **Hallucination & Fake Citations:** Typical chatbots invent paper titles, authors, and page numbers.
4. **Lack of Provenance:** Users cannot easily verify whether an assertion comes from experimental results or tangential author speculation.

---

## 3. Core User Workflows

### Workflow 1: Building a Persistent Research Library
1. User navigates to **My Library**.
2. User creates a targeted collection (e.g., *"Generative Retrieval & Graph RAG"*).
3. User uploads papers (PDF, DOCX, TXT) or uses **Discover Papers** to search arXiv by topic/title and import papers with one click.
4. Background processor extracts text, calculates SHA-256 hash, chunks text, generates FastEmbed vectors, and extracts structured OKF concepts.
5. Document status updates in real time: `Uploaded` → `Extracting Text` → `Chunking` → `Indexing Vectors` → `Extracting Knowledge` → `Ready`.

### Workflow 2: Asking Questions in the Research Workspace
1. User opens **Research** screen.
2. User selects research scope: a specific Collection, Multiple Collections, or Entire Library.
3. User enters a technical question in the multiline composer.
4. KnowledgeBench executes hybrid retrieval (vector similarity + full-text search) and performs OKF relationship expansion.
5. A unified, structured answer is streamed into the conversation thread, accompanied by verified inline citation pills `[1]`, `[2]`.
6. User clicks any citation pill to view the exact passage, source paper, authors, publication date, and page number in the collapsible right drawer.

### Workflow 3: Multi-Turn Exploration & Follow-Up
1. User asks a follow-up question (e.g., *"What are the computational bottlenecks of that approach?"*).
2. The conversation context is preserved without wiping previous messages.
3. Retrieval combines conversation history with the document library.
4. The new answer is appended to the session and saved to **History**.

### Workflow 4: Exploring Interconnected Knowledge
1. User navigates to **Knowledge Explorer**.
2. **Knowledge Graph View:** Interactive SVG canvas displaying concepts as nodes and typed relationships as edges (`depends_on`, `contradicts`, etc.) with zoom, pan, and filter controls.
3. **Concepts View:** Searchable catalog of extracted entities, definitions, confidence scores, and supporting document counts.
4. **Knowledge Files View:** Raw OKF specification inspection showing the generated Markdown frontmatter and Git bundle commit SHAs.

---

## 4. Four Primary Screens Specification

```
┌────────────────────────────────────────────────────────┐
│  KnowledgeBench Navigation:                            │
│  [🔍 Research]  [📚 My Library]  [🕸 Knowledge Explorer] │
│  [📜 Research History]           [⚙️ Settings (Bottom)] │
└────────────────────────────────────────────────────────┘
```

### Screen 1: Research (Primary Product Experience)
- **Main Chat Workspace:**
  - Header with Collection Scope selector pill.
  - Multi-turn conversation container with smooth scrolling.
  - User messages with user badge.
  - Assistant answers formatted in clean markdown: Executive Summary, Key Findings, Limitations / Disagreements.
  - Clickable citation tags `[1]`, `[2]` linking directly to source passages.
  - Action buttons: Copy Answer, Regenerate, Export.
- **Question Composer:**
  - Multiline auto-expanding textarea.
  - `Enter` to submit, `Shift+Enter` for newline.
  - Collection Scope filter dropdown.
  - "Include arXiv Web Discovery" toggle for querying beyond local papers when library context is sparse.
- **Collapsible Right Contextual Drawer (3 Tabs):**
  - **Sources Tab:** Lists cited papers, author names, publication year, similarity score, and exact excerpt.
  - **Knowledge Tab:** Displays concept nodes activated by the query, relation types (`relates_to`, `contradicts`), and provenance.
  - **Retrieval Diagnostics Tab:** Shows technical stats: chunks retrieved, hybrid rank fusion score, embedding latency, generation tokens.

### Screen 2: My Library (Knowledge Base Management)
- **Tab A: Documents:**
  - File drag-and-drop zone supporting PDF, DOCX, TXT.
  - Search and filter bar (by title, author, collection, status).
  - Document table/cards showing: Title, Authors, Year, File Size, Chunk Count, Ingestion Status badge (`Ready`, `Processing`, `Error`), and actions (View, Reprocess, Delete).
- **Tab B: Discover Papers:**
  - Integrated arXiv search bar.
  - Live paper cards showing: Title, Authors, Publication Date, Abstract, arXiv ID.
  - "Import to Library" button that fetches the full abstract/paper into the active collection.
- **Tab C: Collections:**
  - Create, rename, delete collections.
  - Assign documents to one or multiple collections without duplicate vector storage.
  - Document count and last updated timestamp per collection.

### Screen 3: Knowledge Explorer (OKF Representation)
- **View 1: Knowledge Graph:**
  - Interactive SVG force/layered graph.
  - Color-coded node types (Theory, Architecture, Mechanism, Limitation).
  - Relationship labels on edges.
  - Node click triggers side panel showing definition, key facts, and source papers.
  - Controls: Zoom In/Out, Reset View, Search node, Filter by concept type.
- **View 2: Concepts Catalog:**
  - Searchable list of all extracted entities.
  - Metrics: Confidence Score, Citation Count, Number of Connected Relationships.
- **View 3: Knowledge Files:**
  - File tree showing generated `./okf_bundles/<bundle_id>/` files.
  - Live preview of the OKF YAML frontmatter + Markdown body.
  - Git commit SHA snapshot status.

### Screen 4: History (Research Session Logs)
- Searchable list of past research conversations.
- Filtering by collection and date range.
- Summary preview of the last answer.
- "Reopen Conversation" button that restores the entire chat thread into the Research workspace.
- Export session (Markdown / JSON).
- Delete session.

### Secondary Screen: Settings
- Accessible via profile menu or sidebar bottom link.
- Sections:
  - **LLM Settings:** Model selection (`qwen/qwen3.8-27b`, `llama-3.3-70b-versatile`), API base URL, temperature.
  - **Embedding Settings:** Model (`BAAI/bge-small-en-v1.5`), 384 dimensions, local ONNX status.
  - **Retrieval Settings:** Chunk size (350 tokens), overlap (50 tokens), Top-K chunks (8), hybrid search alpha (0.6).
  - **OKF Settings:** Concept extraction confidence threshold (0.80), max concepts per document (8).
  - **Account & Workspace:** Email, workspace name, sign-out.

---

## 5. Non-Functional Requirements

| Metric / Dimension | Specification Target | Verification Method |
| :--- | :--- | :--- |
| **Retrieval Latency** | ≤ 250ms for hybrid vector + keyword search | Time per request logged in API diagnostics |
| **Total Query Latency** | ≤ 2.8s total response time on Groq LPU | Measured from POST to full JSON completion |
| **Citation Precision** | 100% of bracketed citations map to real source passages | Automated regex and foreign key validation |
| **Ingestion Throughput** | Typical 10-page academic PDF processed in < 4s | Measured from upload to `Ready` status |
| **Tenant Isolation** | Strict isolation: User A cannot access User B's documents | Multi-tenant tests asserting 403 / 404 across workspace boundaries |
| **UI Responsiveness** | Dark-mode design system with sub-100ms UI transitions | Framer Motion layout animations without layout shifts |
| **Test Coverage** | Comprehensive unit & integration tests for all pipelines | `pytest tests -v` passing with zero regressions |

