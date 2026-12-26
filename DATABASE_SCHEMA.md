# KnowledgeBench — Database Schema

> **Production:** PostgreSQL 15+ with `pgvector` (`Vector(384)`) + `JSONB` + `tsvector` FTS  
> **Local Dev / Tests:** SQLite (`aiosqlite`) via `app/db/compat.py` (`UniversalUUID`, `UniversalJSON`, `UniversalVector`)  
> **Migrations:** Alembic `001`–`007` (`alembic upgrade head`)

---

## Core Tables

| Table | Key Columns | Notes |
| :--- | :--- | :--- |
| `users` | `id (UUID PK)`, `email (unique)`, `hashed_password`, `is_active`, `created_at` | Tenant identity (bcrypt hashed) |
| `workspaces` | `id (UUID PK)`, `name`, `owner_id (FK users)`, `created_at` | User workspace |
| `collections` | `id (UUID PK)`, `user_id (FK users)`, `name`, `description`, `created_at`, `updated_at` | User-defined paper folders |
| `documents` | `id (UUID PK)`, `owner_id (FK users)`, `title`, `authors`, `abstract`, `publication_year`, `source_type` (`upload`\|`arxiv`), `source_identifier`, `original_file_path`, `content_hash`, `processing_status`, `chunk_count`, `error_message`, `created_at`, `updated_at` | `content_scope` (`full_text` vs `abstract_only`) is derived from `source_type` + saved `.pdf` path |
| `collection_documents` | `(collection_id, document_id) PK`, `added_at` | Many-to-many without duplicating chunks/embeddings |
| `document_chunks` | `id (UUID PK)`, `document_id (FK documents)`, `chunk_index`, `content`, `token_count`, `page_number`, `embedding (Vector(384))`, `metadata_info (JSONB)`, `created_at` | Indexed for `pgvector` cosine distance & FTS |
| `okf_bundles` | `id (UUID PK)`, `name`, `summary`, `git_commit_sha`, `created_at` | Optional Git-backed snapshot metadata (`research_request_id` nullable in migration `006`) |
| `okf_concepts` | `id (UUID PK)`, `document_id (FK documents)`, `bundle_id (FK okf_bundles, nullable)`, `identifier`, `title`, `concept_type`, `description`, `markdown_content`, `key_facts (JSONB)`, `limitations (JSONB)`, `confidence_score (nullable)`, `provenance_sources (JSONB)`, `embedding (Vector(384), nullable)`, `created_at` | Replaced atomically on reprocess only after new extraction succeeds |
| `okf_relations` | `id (UUID PK)`, `bundle_id (nullable)`, `source_concept_id (FK okf_concepts)`, `target_concept_id (FK okf_concepts)`, `source_identifier`, `target_identifier`, `relation_type`, `weight`, `description`, `evidence_reference`, `validation_status` (`validated`\|`weak_evidence`\|`unvalidated`\|`rejected`), `created_at` | Groundedness validated by `services/okf/validator.py` |
| `research_sessions` | `id (UUID PK)`, `user_id (FK users)`, `collection_id (FK collections, SET NULL)`, `title`, `conversation_summary (nullable)`, `summary_message_count (int, default 0)`, `created_at`, `updated_at` | Multi-turn conversation threads with rolling summary for long chats |
| `research_messages` | `id (UUID PK)`, `session_id (FK research_sessions)`, `role`, `content`, `citations (JSONB)`, `retrieval_metadata (JSONB)`, `created_at` | Stores verified citations with 900-char excerpts |
| `evaluation_records` | `id (UUID PK)`, `session_id (FK research_sessions, nullable)`, `question`, `factual_score (nullable)`, `completeness_score (nullable)`, `citation_precision (nullable)`, `hallucination_rate (nullable)`, `okf_enriched`, `latency_ms`, `created_at` | Unmeasured quality metrics remain `NULL` (never hardcoded) |

---

## Migration Note
Migration `backend/alembic/versions/006_research_platform_redesign.py` creates all new tables and idempotently aligns legacy `okf_bundles`, `okf_concepts`, and `okf_relations` columns with the live SQLAlchemy models using `sa.inspect(bind)`. Migration `007_session_conversation_summary.py` adds `conversation_summary` and `summary_message_count` to `research_sessions`.
