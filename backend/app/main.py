from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from app.core.config import settings
from app.core.logging import configure_logging
from app.core.errors import KBError, kb_error_handler, validation_error_handler
from app.api.health import router as health_router
from app.api.research import router as research_router
from app.api.evaluations import router as evaluations_router
from app.api.automation import router as automation_router
from app.api.auth import router as auth_router

configure_logging(settings.log_level)

app = FastAPI(
    title="KnowledgeBench API",
    version="0.1.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    description="Research & Knowledge Evaluation Platform with RAG, OKF, and Hybrid pipelines."
)

cors_origins = [origin.strip() for origin in settings.backend_cors_origins.split(",") if origin.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.add_exception_handler(KBError, kb_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)

app.include_router(health_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(research_router, prefix="/api")
app.include_router(evaluations_router, prefix="/api")
app.include_router(automation_router, prefix="/api")



