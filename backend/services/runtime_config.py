from __future__ import annotations

import os
from typing import Any

REQUIRED_ENV_VARS = ("SUPABASE_URL", "SUPABASE_SERVICE_KEY", "AI_GUEST_SESSION_SECRET")


def _environment_name() -> str:
    return (
        os.getenv("APP_ENV")
        or os.getenv("ENVIRONMENT")
        or os.getenv("NODE_ENV")
        or "development"
    ).lower()


def validate_runtime_environment() -> dict[str, Any]:
    missing = [name for name in REQUIRED_ENV_VARS if not (os.getenv(name) or "").strip()]
    primary = os.getenv("AI_PRIMARY_PROVIDER", "openai").lower().strip()
    if primary not in {"openai", "groq"}:
        raise RuntimeError("AI_PRIMARY_PROVIDER must be openai or groq")
    if primary == "openai" and not os.getenv("OPENAI_API_KEY"):
        missing.append("OPENAI_API_KEY")
    if primary == "groq" and not os.getenv("GROQ_API_KEY"):
        missing.append("GROQ_API_KEY")
    if primary == "groq" and os.getenv("AI_GROQ_ENABLED") != "true":
        raise RuntimeError("AI_GROQ_ENABLED must be true when Groq is primary")
    if missing:
        missing_list = ", ".join(missing)
        raise RuntimeError(f"Missing required environment variables: {missing_list}")
    if len(os.environ["AI_GUEST_SESSION_SECRET"].encode("utf-8")) < 32:
        raise RuntimeError("AI_GUEST_SESSION_SECRET must be at least 32 UTF-8 bytes")

    environment = _environment_name()
    warnings: list[str] = []
    frontend_origin = (os.getenv("FRONTEND_ORIGIN") or "").strip()

    if environment in {"production", "staging"} and not frontend_origin:
        warnings.append(
            "FRONTEND_ORIGIN is not set. Browser requests may fail CORS checks outside localhost."
        )

    return {
        "environment": environment,
        "frontend_origin": frontend_origin or None,
        "warnings": warnings,
    }
