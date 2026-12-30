from pydantic_settings import BaseSettings, SettingsConfigDict
from functools import lru_cache

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # LLM (Groq default, OpenAI / Gemini / OpenRouter compatible)
    groq_api_key: str = ""
    groq_base_url: str = "https://api.groq.com/openai/v1"
    llm_api_key: str = ""
    llm_base_url: str = ""
    llm_model: str = "qwen/qwen3.8-27b"
    okf_model: str = ""  # Optional separate high-limit model for background concept extraction
    fallback_llm_api_key: str = ""
    fallback_llm_base_url: str = ""
    fallback_llm_model: str = ""
    llm_max_tokens: int = 850
    okf_max_tokens: int = 750
    okf_max_sections: int = 3
    okf_extraction_concurrency: int = 1
    session_summary_window: int = 6
    session_summary_trigger: int = 4
    session_summary_max_tokens: int = 300
    openai_api_key: str = ""
    openai_llm_model: str = "gpt-4o-mini"
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dims: int = 384
    openai_embedding_model: str = "text-embedding-3-small"
    openai_embedding_dims: int = 1536

    # Database
    database_url: str = "postgresql+asyncpg://kb_user:kb_password@localhost:5432/knowledgebench"

    # Redis / Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"
    use_celery_worker: bool = False

    # Storage
    upload_storage_dir: str = "./uploads/storage"

    # Security
    secret_key: str = "knowledgebench-insecure-dev-secret-key-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440
    max_upload_size_mb: int = 20
    rate_limit_per_minute: int = 60

    # Cost controls
    max_tokens_per_run: int = 8000
    max_cost_usd_per_run: float = 0.50

    # OKF
    okf_bundles_dir: str = "./okf_bundles"
    okf_cross_doc_min_sim: float = 0.80
    okf_cross_doc_min_lexical: float = 0.25
    okf_provenance_min_score: float = 0.32
    okf_provenance_max_chunks: int = 3

    # Retrieval diversity (per-document balance)
    # Modes: "auto" (V3 query-intent-gated), "always" (V2 unconditional), "off" (pure relevance)
    retrieval_diversity_mode: str = "auto"
    retrieval_max_chunks_per_doc: int = 3
    retrieval_doc_diversity_penalty: float = 0.08
    retrieval_diversity_min_score_ratio: float = 0.72

    # App
    environment: str = "development"
    backend_cors_origins: str = "http://localhost:5173,http://localhost:3000"
    log_level: str = "INFO"

    @property
    def is_default_secret(self) -> bool:
        val = (self.secret_key or "").strip()
        insecure_values = {
            "",
            "knowledgebench-insecure-dev-secret-key-change-in-production",
            "REPLACE_WITH_64_CHAR_RANDOM_HEX",
        }
        return val in insecure_values or len(val) < 32

@lru_cache()
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
