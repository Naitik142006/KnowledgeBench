# KnowledgeBench — System Architecture & Technical Design

> **Architecture Style:** Modular Asynchronous Monolith  
> **Backend:** FastAPI (Python 3.11+) | **Frontend:** React 18/19 + TypeScript + Vite  
> **Database:** PostgreSQL with `pgvector` | **Cache & Queue:** Redis & Celery  
> **Embeddings:** Local FastEmbed ONNX (BAAI/bge-small-en-v1.5) | **LLM:** Groq LPU  

---

## 1. Overall System Architecture

KnowledgeBench is designed as a high-performance **Modular Monolith**. It avoids unnecessary microservices overhead while strictly enforcing domain boundaries between Ingestion, RAG Retrieval, OKF Semantic Representation, and Chat Session Orchestration.

```mermaid
flowchart TD
    subgraph Client_Layer["Frontend Layer (React 18 + Vite + TS)"]
        UI_Nav["Sidebar Navigation\n(4 Core Screens + Settings)"]
        UI_Research["Screen 1: Research Workspace\n(Chat, Unified Answer, Citations)"]
        UI_Library["Screen 2: My Library\n(Upload, Discover, Collections)"]
        UI_Explorer["Screen 3: Knowledge Explorer\n(SVG Graph, Concepts, OKF Files)"]
        UI_History["Screen 4: Research History\n(Sessions, Reopen, Export)"]
        UI_Header["Top Header & Processing Indicator"]
    end

    subgraph API_Gateway["FastAPI ASGI REST Server"]
        AuthRouter["/api/auth (JWT + bcrypt)"]
        ColRouter["/api/collections (CRUD)"]
        DocRouter["/api/documents (Upload & Status)"]
        DiscRouter["/api/discovery (arXiv Search & Import)"]
        ResRouter["/api/research (Ask & Sessions)"]
        KnowRouter["/api/knowledge (Graph & OKF Files)"]
    end

    subgraph Core_Services["Modular Business Logic Services"]
        IngestService["Document Ingestion & Text Extraction\n(pypdf, python-docx, bs4)"]
        ChunkService["Token-Aware Chunker\n(tiktoken 350 tokens, 50 overlap)"]
        EmbedService["Local FastEmbed ONNX\n(BAAI/bge-small-en-v1.5 384-d)"]
        RetrieverService["Hybrid Retrieval Engine\n(pgvector Cosine + tsvector + RRF)"]
        OKFService["OKF Knowledge Engine\n(Concept extraction, relations, Git snapshots)"]
        ResearchService["Unified Answer Generator\n(Evidence synthesis, inline citation mapping)"]
    end

    subgraph Persistence_Layer["Data & Storage Layer"]
        PG_DB[(PostgreSQL Database)]
        PG_Vector[(pgvector Cosine Indexes)]
        OKF_Git[("./okf_bundles/ Git Repository")]
        FileStorage[("./uploads/ Document Storage")]
    end

    subgraph Async_Workers["Background Workers"]
        CeleryWorker["Celery / BackgroundTasks Worker"]
        RedisBroker["Redis Message Broker"]
    end

    Client_Layer <--> API_Gateway
    API_Gateway --> Core_Services
    Core_Services --> Persistence_Layer
    Core_Services <--> Async_Workers
```

---

## 2. Document Ingestion Architecture

Document ingestion handles user file uploads (PDF, DOCX, TXT) and arXiv paper imports. It guarantees idempotency, duplicate prevention via SHA-256 content hashing, and progressive processing status updates.

```mermaid
flowchart TD
    Upload([User Uploads PDF / DOCX / TXT or Discovers arXiv Paper]) --> FileValid{Valid File Format & Size?}
    FileValid -- No --> ErrMsg[Return 400 Bad Request]
    FileValid -- Yes --> HashCalc[Compute SHA-256 Content Hash]
    
    HashCalc --> DupCheck{Hash already exists in workspace?}
    DupCheck -- Yes --> LinkDoc[Link existing document to Collection]
    DupCheck -- No --> SaveFile[Save Original File to ./uploads/storage/]
    
    SaveFile --> Status1[Set Status: 'extracting_text']
    Status1 --> TextExtract[Extract Plaintext & Page Metadata via pypdf/docx]
    
    TextExtract --> Status2[Set Status: 'chunking']
    Status2 --> Chunker[Chunk Text: 350 tokens, 50 overlap with Page References]
    
    Chunker --> Status3[Set Status: 'indexing_vectors']
    Status3 --> FastEmbed[Compute 384-d Embeddings via FastEmbed ONNX]
    FastEmbed --> PGInsert[Bulk Insert Chunks & Vectors into PostgreSQL pgvector]
    
    PGInsert --> Status4[Set Status: 'extracting_knowledge']
    Status4 --> OKFExtract[Run OKF Extractor: Identify Concepts, Typed Edges & Facts]
    OKFExtract --> GitCommit[Commit YAML/Markdown bundle to ./okf_bundles/<bundle_id>/]
    
    GitCommit --> StatusReady[Set Status: 'ready']
    LinkDoc --> StatusReady
```

---

## 3. Standard RAG Engine Architecture

Standard RAG provides the solid, highly-accurate foundation for all evidence retrieval and synthesis. It uses Reciprocal Rank Fusion (RRF) to merge vector semantic similarity and PostgreSQL full-text keyword matching.

```mermaid
flowchart TD
    UserQ([User Question + Collection Scope]) --> EmbedQ[Embed Query via FastEmbed BGE-small]
    
    subgraph Dual_Retrieval["Dual Retrieval Channels"]
        EmbedQ --> VectorSearch["pgvector Cosine Search\n(chunks.embedding <=> query_vec)\nTop 16 Chunks"]
        UserQ --> KeywordSearch["PostgreSQL Full-Text Search\n(to_tsvector @@ plainto_tsquery)\nTop 16 Chunks"]
    end
    
    VectorSearch --> RRF["Reciprocal Rank Fusion (RRF)\nScore = 0.6 * VectorRank + 0.4 * KeywordRank"]
    KeywordSearch --> RRF
    
    RRF --> Filter["Filter by Collection / Documents Ownership"]
    Filter --> TopK["Select Top 8 Most Relevant Evidence Chunks"]
    TopK --> Assembly["Context Assembly with [1], [2] Citation Headers"]
    
    Assembly --> LLM["Groq LPU (Qwen 27B / Llama 3)"]
    LLM --> AnswerGen["Grounded Answer with Verified Inline Citations"]
```

---

## 4. OKF Structured Knowledge Generation Architecture

Following the official Google Open Knowledge Format specification, knowledge is represented as typed concepts and verified relationships with provenance.

```mermaid
flowchart TD
    Corpus["Ingested Document Plaintext / Chunks"] --> Extractor["LLM OKF Extraction Prompt (Temp=0.1)"]
    
    Extractor --> StructuredJSON["Structured JSON Output\n• Concepts (title, type, description, facts, limits)\n• Relations (source, target, type, weight, reason)"]
    
    StructuredJSON --> SchemaValidator{Valid OKF Schema?}
    SchemaValidator -- No --> Repair[Schema Healing / Fallback]
    SchemaValidator -- Yes --> GraphStore
    Repair --> GraphStore
    
    subgraph GraphStore["OKF Dual Persistence"]
        DB_Nodes["okf_concepts table in PostgreSQL"]
        DB_Edges["okf_relations table in PostgreSQL"]
        Git_MD["Markdown files with YAML frontmatter in ./okf_bundles/"]
    end
    
    Git_MD --> GitCommit["Git Commit Snapshot with SHA-256 Hash"]
```

---

## 5. Knowledge-Enriched Retrieval Architecture

The crucial architectural correction: **OKF does not compete with RAG; it enriches it.**

```mermaid
flowchart TD
    Query([User Question]) --> StdRAG[Execute Standard Hybrid RAG Retrieval]
    StdRAG --> Chunks[Retrieved Top Evidence Chunks]
    
    Chunks --> EntityMatch[Identify Core Concepts Mentioned in Retrieved Chunks]
    EntityMatch --> GraphLookup{Are there related OKF concepts in Graph?}
    
    GraphLookup -- No --> PureRAG[Continue with Standard RAG Context Only]
    GraphLookup -- Yes --> Traverse["Traverse Connected Relationships\n(depends_on, contradicts, subconcept_of)"]
    
    Traverse --> RelevanceCheck{Are connected concepts relevant to Question?}
    RelevanceCheck -- No --> PureRAG
    RelevanceCheck -- Yes --> EnrichContext["Append Structured Knowledge Graph Triples to Context"]
    
    PureRAG --> Synthesize["Unified Answer Generator (Groq LPU)"]
    EnrichContext --> Synthesize
    
    Synthesize --> UnifiedAnswer([One Comprehensive Answer with Citations & Knowledge Badges])
```

---

## 6. Complete Research Workflow

```mermaid
sequenceDiagram
    autonumber
    actor User as Researcher
    participant UI as React Frontend
    participant API as FastAPI Router
    participant RAG as Retrieval & OKF Service
    participant LLM as Groq Inference Engine
    participant DB as PostgreSQL + pgvector

    User->>UI: Types question in Research Workspace
    UI->>API: POST /api/research/ask {question, collection_id}
    API->>RAG: Retrieve evidence & check knowledge connections
    RAG->>DB: Cosine distance + tsvector search on collection chunks
    DB-->>RAG: Top 8 evidence chunks
    RAG->>DB: Query OKF concepts & relations matching chunks
    DB-->>RAG: Related concept triples
    RAG->>LLM: Formulate context (Passages + OKF Triples) with strict citation rules
    LLM-->>RAG: Synthesized answer with [1], [2] citations
    RAG->>DB: Store ResearchSession and ResearchMessage
    RAG-->>API: Unified response (Answer, Citations, Knowledge, Diagnostics)
    API-->>UI: 200 OK Response
    UI->>User: Displays formatted answer + opens Sources & Knowledge drawer
```

---

## 7. Database Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ WORKSPACES : owns
    USERS ||--o{ COLLECTIONS : creates
    WORKSPACES ||--o{ RESEARCH_SESSIONS : contains
    COLLECTIONS ||--o{ COLLECTION_DOCUMENTS : contains
    DOCUMENTS ||--o{ COLLECTION_DOCUMENTS : assigned_to
    DOCUMENTS ||--o{ DOCUMENT_CHUNKS : splits_into
    DOCUMENTS ||--o{ CONCEPTS : generates
    CONCEPTS ||--o{ CONCEPT_RELATIONS : source_node
    CONCEPTS ||--o{ CONCEPT_RELATIONS : target_node
    RESEARCH_SESSIONS ||--o{ RESEARCH_MESSAGES : contains
    RESEARCH_SESSIONS ||--o{ EVALUATION_RECORDS : evaluated_by

    USERS {
        uuid id PK
        string email
        string hashed_password
        boolean is_active
        timestamp created_at
    }

    COLLECTIONS {
        uuid id PK
        uuid user_id FK
        string name
        string description
        timestamp created_at
    }

    DOCUMENTS {
        uuid id PK
        uuid owner_id FK
        string title
        string authors
        text abstract
        int publication_year
        string source_type
        string original_file_path
        string content_hash
        string processing_status
        timestamp created_at
    }

    DOCUMENT_CHUNKS {
        uuid id PK
        uuid document_id FK
        int chunk_index
        text content
        vector embedding_384
        int page_number
        jsonb metadata
    }

    CONCEPTS {
        uuid id PK
        uuid document_id FK
        string identifier
        string name
        string concept_type
        text description
        float confidence
        jsonb provenance
    }

    CONCEPT_RELATIONS {
        uuid id PK
        uuid source_concept_id FK
        uuid target_concept_id FK
        string relationship_type
        text evidence_reference
        float confidence
        string validation_status
    }

    RESEARCH_SESSIONS {
        uuid id PK
        uuid user_id FK
        uuid collection_id FK
        string title
        timestamp created_at
    }

    RESEARCH_MESSAGES {
        uuid id PK
        uuid session_id FK
        string role
        text content
        jsonb citations
        jsonb retrieval_metadata
        timestamp created_at
    }
```

