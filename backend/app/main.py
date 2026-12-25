from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from jose import JWTError, jwt
from app.core.config import settings
from app.core.logging import configure_logging, get_logger
from app.core.errors import KBError, kb_error_handler, validation_error_handler
from app.core.rate_limit import check_rate_limit
from app.db.database import init_db

from app.api.health import router as health_router
from app.api.auth import router as auth_router
from app.api.collections import router as collections_router
from app.api.documents import router as documents_router
from app.api.discovery import router as discovery_router
from app.api.research import router as research_router
from app.api.knowledge import router as knowledge_router
from app.api.evaluation import router as evaluation_router

configure_logging(settings.log_level)
logger = get_logger("app.main")

@asynccontextmanager
async def lifespan(_app: FastAPI):
    if settings.is_default_secret:
        if settings.environment.lower() == "production":
            raise RuntimeError("SECRET_KEY must be set to a strong value in production.")
        logger.warning("using_default_dev_secret_key")
    await init_db()
    yield

app = FastAPI(
    title="KnowledgeBench API",
    version="2.0.0",
    docs_url="/api/docs",
    openapi_url="/api/openapi.json",
    description="Research RAG & Knowledge Intelligence Platform powered by Standard RAG & Open Knowledge Format (OKF).",
    lifespan=lifespan,
)

@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    if path.startswith("/api/") and path not in ("/api/health", "/api/docs", "/api/openapi.json"):
        auth_header = request.headers.get("authorization", "")
        client_host = request.client.host if request.client else "unknown"
        client_key = f"ip:{client_host}"
        if auth_header.lower().startswith("bearer "):
            raw_token = auth_header[7:].strip()
            try:
                payload = jwt.decode(
                    raw_token,
                    settings.secret_key,
                    algorithms=[settings.jwt_algorithm],
                )
                sub = payload.get("sub")
                if sub:
                    client_key = f"user:{sub}"
            except JWTError:
                # Invalid/spoofed tokens stay keyed by caller IP so changing header cannot bypass limits
                pass
        if not check_rate_limit(client_key):
            return JSONResponse(
                status_code=429,
                content={"detail": "Rate limit exceeded. Please retry shortly."},
            )

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response

cors_origins = [origin.strip() for origin in settings.backend_cors_origins.split(",") if origin.strip()]
if "*" in cors_origins:
    app.add_middleware(
        CORSMiddleware,
        allow_origin_regex=r"^https?://.*",
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cors_origins or ["http://localhost:5173", "http://localhost:3000"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

app.add_exception_handler(KBError, kb_error_handler)
app.add_exception_handler(RequestValidationError, validation_error_handler)

# Mount REST API Routers
app.include_router(health_router, prefix="/api")
app.include_router(auth_router, prefix="/api")
app.include_router(collections_router, prefix="/api")
app.include_router(documents_router, prefix="/api")
app.include_router(discovery_router, prefix="/api")
app.include_router(research_router, prefix="/api")
app.include_router(knowledge_router, prefix="/api")
app.include_router(evaluation_router, prefix="/api")
