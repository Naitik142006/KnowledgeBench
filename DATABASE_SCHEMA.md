# KnowledgeBench — Database Schema & Data Architecture

> **Database Engine:** PostgreSQL 15+ with `pgvector` extension  
> **ORM & Driver:** SQLAlchemy 2.0 (Async) + `asyncpg`  
> **Migration Manager:** Alembic  
> **Vector Dimension:** 384 (`BAAI/bge-small-en-v1.5`)  

---

## 1. Schema Overview

The database schema transitions KnowledgeBench from an ephemeral, query-centric store to a **persistent academic research library** with multi-tenant collections, version-controlled document chunks, and an interconnected OKF knowledge graph.

---

## 2. Table Definitions

### 2.1 `users`
Stores user authentication credentials and tenant identity.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Unique user identifier |
| `email` | `VARCHAR(320)` | Unique, Not Null, Indexed | User email address |
| `hashed_password` | `VARCHAR(256)` | Not Null | Bcrypt hashed password |
| `is_active` | `BOOLEAN` | Default `true`, Not Null | User active status |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Registration timestamp |

---

### 2.2 `workspaces`
Provides organizational boundaries for collaborative research spaces.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Workspace identifier |
| `name` | `VARCHAR(256)` | Not Null | Workspace name |
| `owner_id` | `UUID` | Foreign Key → `users.id` (CASCADE) | Owner user ID |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Creation timestamp |

---

### 2.3 `collections`
User-defined research collections (e.g., *"Generative Retrieval & Graph RAG"*).

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Collection identifier |
| `user_id` | `UUID` | Foreign Key → `users.id` (CASCADE) | Creator user ID |
| `name` | `VARCHAR(256)` | Not Null | Collection display name |
| `description` | `TEXT` | Nullable | Optional collection overview |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | Default `now()`, on update `now()` | Last modification timestamp |

---

### 2.4 `documents`
Represents an uploaded or discovered academic research paper.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Document identifier |
| `owner_id` | `UUID` | Foreign Key → `users.id` (CASCADE) | Document owner |
| `title` | `VARCHAR(1024)` | Not Null, Indexed | Paper title |
| `authors` | `TEXT` | Default `""`, Not Null | Formatted author string |
| `abstract` | `TEXT` | Default `""`, Not Null | Paper abstract summary |
| `publication_year`| `INTEGER` | Nullable | Year published |
| `source_type` | `VARCHAR(50)` | Not Null, default `'upload'` | `'upload'`, `'arxiv'`, `'web'` |
| `source_identifier`| `VARCHAR(512)`| Nullable | e.g. `'arxiv:2403.05530'` |
| `original_file_path`| `TEXT` | Nullable | Path in `./uploads/storage/` |
| `content_hash` | `VARCHAR(64)` | Not Null, Indexed | SHA-256 for duplicate check |
| `processing_status`| `VARCHAR(50)` | Not Null, default `'uploaded'` | `'uploaded'`, `'chunking'`, `'indexing'`, `'ready'`, `'failed'` |
| `chunk_count` | `INTEGER` | Default `0`, Not Null | Number of extracted chunks |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Ingestion timestamp |
| `updated_at` | `TIMESTAMPTZ` | Default `now()`, on update `now()` | Status update timestamp |

---

### 2.5 `collection_documents`
Many-to-many junction table associating documents with collections.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `collection_id` | `UUID` | Foreign Key → `collections.id` (CASCADE) | Collection ID |
| `document_id` | `UUID` | Foreign Key → `documents.id` (CASCADE) | Document ID |
| `added_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Association timestamp |

*Primary Key:* `(collection_id, document_id)`

---

### 2.6 `document_chunks`
Stores segmented text passages with 384-dimensional dense vector embeddings.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Chunk identifier |
| `document_id` | `UUID` | Foreign Key → `documents.id` (CASCADE), Indexed | Parent document |
| `chunk_index` | `INTEGER` | Not Null | Sequential index in document |
| `content` | `TEXT` | Not Null | Raw text of chunk |
| `token_count` | `INTEGER` | Default `0`, Not Null | Token count (cl100k_base) |
| `page_number` | `INTEGER` | Nullable | Original PDF page number |
| `embedding` | `Vector(384)` | Nullable, Indexed (Cosine) | FastEmbed BGE-small vector |
| `metadata_info`| `JSONB` | Default `'{}'::jsonb`, Not Null | Section headers, citations |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Creation timestamp |

*Index:* `document_chunks_embedding_idx` on `embedding` using `ivfflat` or `hnsw` with `vector_cosine_ops`.  
*Full-Text Index:* `document_chunks_tsv_idx` on `to_tsvector('english', content)`.

---

### 2.7 `concepts` (OKF Concepts)
Structured entities extracted from documents following the Open Knowledge Format standard.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Concept identifier |
| `document_id` | `UUID` | Foreign Key → `documents.id` (CASCADE), Indexed | Originating document |
| `identifier` | `VARCHAR(255)` | Not Null, Indexed | Kebab-case id (e.g. `graph-rag`) |
| `name` | `VARCHAR(255)` | Not Null | Human-readable concept name |
| `concept_type` | `VARCHAR(64)` | Not Null, default `'entity'` | `'architecture'`, `'theory'`, `'mechanism'`, `'limitation'` |
| `description` | `TEXT` | Not Null | Factual definition |
| `key_facts` | `JSONB` | Default `'[]'::jsonb`, Not Null | List of verified factual claims |
| `limitations` | `JSONB` | Default `'[]'::jsonb`, Not Null | Known challenges or failure modes |
| `confidence` | `FLOAT` | Default `0.85`, Not Null | LLM extraction confidence |
| `provenance` | `JSONB` | Default `'{}'::jsonb`, Not Null | Chunk IDs, citations, quotes |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Extraction timestamp |

---

### 2.8 `concept_relationships` (OKF Relationships)
Typed directional relationships between concepts.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Relationship identifier |
| `source_concept_id`| `UUID` | Foreign Key → `concepts.id` (CASCADE), Indexed | Originating concept |
| `target_concept_id`| `UUID` | Foreign Key → `concepts.id` (CASCADE), Indexed | Target concept |
| `relationship_type`| `VARCHAR(64)` | Not Null | `'depends_on'`, `'relates_to'`, `'contradicts'`, `'subconcept_of'`, `'applies_to'` |
| `description` | `TEXT` | Nullable | Explanation of the relationship |
| `evidence_reference`| `TEXT` | Nullable | Text quote supporting relationship |
| `confidence` | `FLOAT` | Default `0.85`, Not Null | Relationship confidence score |
| `validation_status`| `VARCHAR(32)` | Default `'verified'`, Not Null | `'verified'`, `'inferred'`, `'unsupported'` |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Timestamp |

---

### 2.9 `research_sessions`
Persistent multi-turn conversation sessions.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Session identifier |
| `user_id` | `UUID` | Foreign Key → `users.id` (CASCADE), Indexed | Owner user ID |
| `collection_id` | `UUID` | Foreign Key → `collections.id` (SET NULL), Nullable | Scoped research collection |
| `title` | `VARCHAR(512)` | Not Null | Session title derived from question |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Session start timestamp |
| `updated_at` | `TIMESTAMPTZ` | Default `now()`, on update `now()` | Last query timestamp |

---

### 2.10 `research_messages`
Individual messages (User question and Assistant answer) within a research session.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Message identifier |
| `session_id` | `UUID` | Foreign Key → `research_sessions.id` (CASCADE), Indexed | Parent session ID |
| `role` | `VARCHAR(20)` | Not Null | `'user'` or `'assistant'` |
| `content` | `TEXT` | Not Null | Raw text / Markdown content |
| `citations` | `JSONB` | Default `'[]'::jsonb`, Not Null | Structured list of citation objects |
| `retrieval_metadata`| `JSONB` | Default `'{}'::jsonb`, Not Null | Retrieved chunk count, latency, tokens, OKF enrichment status |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Message timestamp |

---

### 2.11 `evaluation_records`
Automated objective benchmarks measuring RAG vs RAG+OKF retrieval and synthesis.

| Column | Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | Primary Key, default `uuid.uuid4()` | Record identifier |
| `session_id` | `UUID` | Foreign Key → `research_sessions.id` (CASCADE), Nullable | Associated session |
| `question` | `TEXT` | Not Null | Evaluated question |
| `factual_score` | `FLOAT` | Not Null | Adherence to evidence (0-100) |
| `completeness_score`| `FLOAT` | Not Null | Topic coverage (0-100) |
| `citation_precision`| `FLOAT` | Not Null | Citation mapping accuracy (0-100) |
| `hallucination_rate`| `FLOAT` | Not Null | Unsupported claim percentage |
| `okf_enriched` | `BOOLEAN` | Not Null | Whether OKF enriched the context |
| `latency_ms` | `FLOAT` | Not Null | Query execution latency |
| `created_at` | `TIMESTAMPTZ` | Default `now()`, Not Null | Timestamp |

---

## 3. Migration & Data Preservation Strategy

1. **Safety First:** Never drop existing tables without backing up schema.
2. **Alembic Migration Script:** `alembic/versions/006_research_platform_redesign.py`.
3. **Data Preservation:**
   - Existing users and workspaces in Supabase are preserved untouched.
   - Any existing `sources` records can be converted into `documents` with `source_type='legacy'`.
   - Existing chunks are repointed to their respective parent documents.
4. **Clean Retirement:** Obsolete tables (`pipeline_runs`, `benchmark_datasets`, `benchmark_runs`, `schedules`, `job_runs`, `change_alerts`) are safely retired once their new model counterparts are active.

