from __future__ import annotations

import os
import time
from contextlib import asynccontextmanager
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

load_dotenv()

from routers import lease, scam, rights, match
from services.logging_service import bind_request_id, configure_logging, log_event, reset_request_id
from services.runtime_config import validate_runtime_environment
from services.usage_service import GUEST_COOKIE

logger = configure_logging()
AI_PDF_PATHS = {"/lease/analyze", "/lease/ask"}
AI_JSON_PATHS = {
    "/lease/proactive-qa", "/lease/ask-text", "/lease/negotiate-clause",
    "/lease/moveout-checklist", "/scam/check", "/rights/ask",
}
MAX_AI_JSON_BYTES = 200_000
MAX_AI_MULTIPART_BYTES = 8 * 1024 * 1024 + 64 * 1024

# In production set FRONTEND_ORIGIN to the deployed frontend URL
# (e.g. https://rentpilot.vercel.app); localhost stays allowed for dev.
ALLOWED_ORIGINS = ["http://localhost:3000", "http://127.0.0.1:3000"]
if os.getenv("FRONTEND_ORIGIN"):
    ALLOWED_ORIGINS.append(os.getenv("FRONTEND_ORIGIN").rstrip("/"))


@asynccontextmanager
async def lifespan(_: FastAPI):
    config = validate_runtime_environment()
    log_event(
        logger,
        "api_startup_completed",
        environment=config["environment"],
        frontend_origin=config["frontend_origin"],
        allowed_origins=ALLOWED_ORIGINS,
    )
    for warning in config["warnings"]:
        logger.warning(
            warning,
            extra={
                "event": "runtime_configuration_warning",
                "fields": {"environment": config["environment"], "warning": warning},
            },
        )
    yield


app = FastAPI(title="RentPilot API", version="2.0.0", lifespan=lifespan)


@app.middleware("http")
async def instrument_requests(request: Request, call_next):
    """Attach a request id and return unhandled errors as JSON."""
    request_id = request.headers.get("x-request-id") or str(uuid4())
    request.state.request_id = request_id
    token = bind_request_id(request_id)
    started_at = time.perf_counter()
    try:
        max_bytes = (
            MAX_AI_MULTIPART_BYTES if request.url.path in AI_PDF_PATHS else
            MAX_AI_JSON_BYTES if request.url.path in AI_JSON_PATHS else None
        )
        if max_bytes is not None:
            try:
                declared = int(request.headers.get("content-length", "0"))
            except ValueError:
                declared = max_bytes + 1
            if declared > max_bytes:
                return JSONResponse(status_code=413, content={"detail": "AI request body is too large."})
            chunks = []
            received = 0
            async for chunk in request.stream():
                received += len(chunk)
                if received > max_bytes:
                    return JSONResponse(status_code=413, content={"detail": "AI request body is too large."})
                chunks.append(chunk)
            request._body = b"".join(chunks)
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        guest_cookie = getattr(request.state, "guest_ai_cookie", None)
        if guest_cookie:
            secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
            response.set_cookie(
                GUEST_COOKIE, guest_cookie, max_age=86400, httponly=True,
                secure=secure, samesite="none" if secure else "lax",
            )
        return response
    except Exception as exc:  # noqa: BLE001
        # Do not echo exception details: upstream errors can contain lease content.
        logger.error(
            "Unhandled request error",
            extra={
                "event": "unhandled_exception",
                "fields": {
                    "method": request.method,
                    "path": request.url.path,
                    "exception_type": type(exc).__name__,
                    "duration_ms": round((time.perf_counter() - started_at) * 1000, 2),
                },
            },
        )
        headers = {}
        origin = request.headers.get("origin", "")
        if origin in ALLOWED_ORIGINS:
            headers = {
                "Access-Control-Allow-Origin": origin,
                "Access-Control-Allow-Credentials": "true",
                "X-Request-ID": request_id,
            }
        return JSONResponse(
            status_code=500,
            content={"detail": "Internal server error."},
            headers=headers,
        )
    finally:
        reset_request_id(token)


app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(lease.router, prefix="/lease", tags=["Lease"])
app.include_router(scam.router, prefix="/scam", tags=["Scam"])
app.include_router(rights.router, prefix="/rights", tags=["Rights"])
app.include_router(match.router, prefix="/match", tags=["Match"])


@app.get("/health")
async def health_check():
    return {"status": "ok"}
