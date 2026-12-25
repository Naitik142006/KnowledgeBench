# KnowledgeBench — API Specification & Documentation

> **Base URL:** `/api`  
> **Protocol:** HTTPS / HTTP REST  
> **Auth Scheme:** HTTP Bearer JWT (`Authorization: Bearer <token>`)  
> **Data Format:** JSON (`application/json`) / Multipart Form Data (`multipart/form-data`)  

---

## 1. Endpoint Transition Map

| Old Endpoint | Old Purpose | Decision | Replacement / Target Endpoint |
| :--- | :--- | :--- | :--- |
| `POST /api/auth/register` | User signup | **RETAIN** | `POST /api/auth/register` |
| `POST /api/auth/login` | User login | **RETAIN** | `POST /api/auth/login` |
| `GET /api/auth/me` | Current user profile | **RETAIN** | `GET /api/auth/me` |
| `POST /api/research/` | Old Tri-Pipeline execution | **REPLACE** | `POST /api/research/ask` |
| `GET /api/research/{id}/status` | Tri-Pipeline status | **REPLACE** | `GET /api/research/sessions/{id}` |
| `GET /api/research/latest/graph` | Ephemeral graph | **REFACTOR** | `GET /api/knowledge/graph` |
| `GET /api/evaluations/` | Tri-Pipeline win-rate | **REMOVE** | Consolidated into query diagnostics |
| `POST /api/automation/schedules`| Cron scheduler | **REMOVE** | Replaced by direct document ingestion |
| *None* | Document upload | **NEW** | `POST /api/documents/upload` |
| *None* | Document catalog | **NEW** | `GET /api/documents` |
| *None* | Document status / delete | **NEW** | `GET /api/documents/{id}`, `DELETE /api/documents/{id}` |
| *None* | Document reprocess | **NEW** | `POST /api/documents/{id}/reprocess` |
| *None* | Collection management | **NEW** | `GET /api/collections`, `POST /api/collections`, `DELETE /api/collections/{id}` |
| *None* | arXiv paper discovery | **NEW** | `GET /api/discovery/arxiv/search`, `POST /api/discovery/arxiv/import` |
| *None* | Multi-turn sessions | **NEW** | `GET /api/research/sessions`, `POST /api/research/sessions/{id}/messages` |
| *None* | OKF Knowledge Files | **NEW** | `GET /api/knowledge/files`, `GET /api/knowledge/concepts` |

---

## 2. Authentication Endpoints

### 2.1 `POST /api/auth/register`
Creates a new tenant user account.

**Request Body:**
```json
{
  "email": "researcher@university.edu",
  "password": "SecurePassword123!",
  "workspace_name": "AI Systems Lab"
}
```

**Response (200 OK):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsIn...",
  "token_type": "bearer",
  "user": {
    "id": "c1f7b7a2-...",
    "email": "researcher@university.edu",
    "is_active": true
  },
  "workspace": {
    "id": "e4d3a2b1-...",
    "name": "AI Systems Lab"
  }
}
```

---

## 3. Collections API

### 3.1 `GET /api/collections`
Returns all research collections belonging to the current user.

**Response (200 OK):**
```json
[
  {
    "id": "7a3e8b1c-...",
    "name": "Retrieval-Augmented Generation",
    "description": "Foundational papers on dense, sparse, and graph RAG.",
    "document_count": 8,
    "created_at": "2026-11-01T10:00:00Z"
  }
]
```

### 3.2 `POST /api/collections`
Creates a new research collection.

**Request Body:**
```json
{
  "name": "State Space Models & Mamba",
  "description": "Sub-quadratic sequence modeling architectures."
}
```

---

## 4. Documents API

### 4.1 `POST /api/documents/upload`
Uploads a research paper (PDF, DOCX, TXT) and enqueues background processing.

**Headers:** `Content-Type: multipart/form-data`  
**Form Fields:**
- `file`: Binary file upload (max 50MB)
- `collection_id`: Optional UUID of collection to assign paper to
- `title`: Optional custom title (defaults to parsed filename/PDF title)

**Response (202 Accepted):**
```json
{
  "document_id": "9b2c3d4e-...",
  "title": "Attention Is All You Need.pdf",
  "status": "extracting_text",
  "content_hash": "a1b2c3d4...",
  "message": "Document uploaded successfully and queued for ingestion."
}
```

### 4.2 `GET /api/documents`
Lists documents with pagination and status filters.

**Query Parameters:**
- `collection_id` (optional): Filter by collection
- `status` (optional): Filter by status (`ready`, `chunking`, etc.)
- `search` (optional): Filter by title or author

**Response (200 OK):**
```json
{
  "total": 14,
  "documents": [
    {
      "id": "9b2c3d4e-...",
      "title": "Attention Is All You Need",
      "authors": "Vaswani et al.",
      "publication_year": 2017,
      "source_type": "upload",
      "chunk_count": 42,
      "processing_status": "ready",
      "created_at": "2026-11-01T12:00:00Z"
    }
  ]
}
```

### 4.3 `GET /api/documents/{id}/status`
Returns real-time processing status of an uploaded document.

**Response (200 OK):**
```json
{
  "id": "9b2c3d4e-...",
  "processing_status": "indexing_vectors",
  "progress_pct": 65,
  "chunk_count": 42,
  "concepts_count": 6,
  "error_message": null
}
```

---

## 5. Paper Discovery API (arXiv Integration)

### 5.1 `GET /api/discovery/arxiv/search`
Searches arXiv directly for academic research papers.

**Query Parameters:**
- `query`: Search string (e.g., `"Graph RAG knowledge"`)
- `max_results`: Number of papers to fetch (default: 10, max: 20)

**Response (200 OK):**
```json
[
  {
    "arxiv_id": "2404.16130",
    "title": "From Local to Global: A Graph RAG Approach to Query-Focused Summarization",
    "authors": ["Darren Edge", "Ha Trinh", "Newman Cheng"],
    "abstract": "We present Graph RAG, an approach that combines knowledge graph construction with RAG...",
    "published_at": "2024-04-24T17:00:00Z",
    "pdf_url": "http://arxiv.org/pdf/2404.16130v1"
  }
]
```

### 5.2 `POST /api/discovery/arxiv/import`
Imports a discovered arXiv paper directly into the user's research collection.

**Request Body:**
```json
{
  "arxiv_id": "2404.16130",
  "collection_id": "7a3e8b1c-..."
}
```

---

## 6. Research & Synthesis API

### 6.1 `POST /api/research/ask`
The primary research endpoint. Performs hybrid retrieval across the scoped collection, evaluates OKF concept connections, and synthesizes a unified answer with citations.

**Request Body:**
```json
{
  "question": "How does Graph RAG improve retrieval precision over dense vector search?",
  "collection_id": "7a3e8b1c-...",
  "session_id": null,
  "enable_web_discovery": false
}
```

**Response (200 OK):**
```json
{
  "session_id": "e8d7c6b5-...",
  "message_id": "1a2b3c4d-...",
  "answer": "Graph RAG enhances dense retrieval by structuring document entities into an interconnected ontology graph [1]...\n\n## Key Findings\n- **Multi-hop reasoning**: Vector search struggles when evidence spans across multiple sections [1].\n- **Community summarization**: Graph partitions allow high-level thematic queries [2].\n\n## Major Limitations\n- Higher computational extraction overhead during ingestion [2].",
  "citations": [
    {
      "number": 1,
      "document_id": "9b2c3d4e-...",
      "document_title": "From Local to Global: A Graph RAG Approach",
      "authors": "Edge et al.",
      "page_number": 3,
      "passage": "Standard RAG fails on global questions requiring entity graph traversals...",
      "similarity_score": 0.89
    }
  ],
  "knowledge_enrichment": {
    "is_enriched": true,
    "activated_concepts": [
      {
        "name": "Graph RAG",
        "type": "architecture",
        "relation": "depends_on",
        "target": "Knowledge Graph Extraction"
      }
    ]
  },
  "diagnostics": {
    "chunks_retrieved": 8,
    "retrieval_latency_ms": 142.5,
    "synthesis_latency_ms": 1280.0,
    "total_tokens": 780
  }
}
```

---

## 7. Knowledge Explorer API

### 7.1 `GET /api/knowledge/graph`
Returns the complete concept graph for the user's library or specific collection.

**Query Parameters:**
- `collection_id`: Optional collection filter

**Response (200 OK):**
```json
{
  "nodes": [
    {
      "id": "concept-1",
      "identifier": "graph-rag",
      "name": "Graph RAG",
      "type": "architecture",
      "description": "Combines graph structure with passage retrieval.",
      "confidence": 0.94,
      "document_count": 3
    }
  ],
  "edges": [
    {
      "source": "concept-1",
      "target": "concept-2",
      "relation_type": "depends_on",
      "evidence": "Graph RAG relies upon extracted knowledge graphs."
    }
  ],
  "git_commit_sha": "d4e5f6a7b8c9..."
}
```

### 7.2 `GET /api/knowledge/files`
Returns generated OKF bundles and markdown contents for inspection.

