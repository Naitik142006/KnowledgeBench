from fastapi import Request
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

class KBError(Exception):
    def __init__(self, message: str, code: str = "KB_ERROR", status: int = 500):
        super().__init__(message)
        self.message = message
        self.code = code
        self.status = status

async def kb_error_handler(request: Request, exc: KBError):
    return JSONResponse(
        status_code=exc.status,
        content={"error": {"code": exc.code, "message": exc.message}},
    )

async def validation_error_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"error": {"code": "VALIDATION_ERROR", "message": str(exc.errors())}},
    )
