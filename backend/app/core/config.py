from pydantic_settings import BaseSettings, SettingsConfigDict
from functools import lru_cache

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    # LLM
    openai_api_key: str = ""
    openai_llm_model: str = "gpt-4o-mini"
    openai_embedding_model: str = "text-embedding-3-small"
    openai_embedding_dims: int = 1536

    # Search
    brave_api_key: str = ""
    brave_search_count: int = 10

    # Database
    database_url: str = "postgresql+asyncpg://kb_user:kb_password@localhost:5432/knowledgebench"

    # Redis / Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/1"
    celery_result_backend: str = "redis://localhost:6379/2"

    # Security
    secret_key: str = "knowledgebench-insecure-dev-secret-key-change-in-production"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 1440

    # Cost controls
    max_tokens_per_run: int = 8000
    max_cost_usd_per_run: float = 0.50

    # OKF
    okf_bundles_dir: str = "./okf_bundles"

    # App
    environment: str = "development"
    backend_cors_origins: str = "http://localhost:5173,http://localhost:3000"
    log_level: str = "INFO"

@lru_cache()
def get_settings() -> Settings:
    return Settings()

settings = get_settings()
