"""Auth, bounded AI-call reservations, and non-lease response caching."""
import hashlib
import hmac
import os
import secrets
from contextvars import ContextVar
from dataclasses import dataclass
from typing import Any

import requests
from fastapi import HTTPException, Request

from database import SUPABASE_URL, SUPABASE_SERVICE_KEY, get_supabase

# Daily per-user limits (overridable via env without code changes).
DAILY_LIMITS = {
    "lease": int(os.getenv("QUOTA_LEASE_PER_DAY", "3")),
    "lease_qa": int(os.getenv("QUOTA_LEASE_QA_PER_DAY", "10")),
    "scam": int(os.getenv("QUOTA_SCAM_PER_DAY", "5")),
    "rights": int(os.getenv("QUOTA_RIGHTS_PER_DAY", "10")),
}

GUEST_COOKIE = "rp_guest_ai_session"
GUEST_DAILY_LIMIT = int(os.getenv("AI_GUEST_CALLS_PER_DAY", "8"))
GLOBAL_DAILY_LIMIT = int(os.getenv("AI_GLOBAL_CALLS_PER_DAY", "200"))
USER_DAILY_LIMIT = int(os.getenv("AI_USER_CALLS_PER_DAY", str(sum(DAILY_LIMITS.values()))))


def _guest_secret() -> bytes:
    """A shared secret keeps guest identity stable across workers and restarts."""
    value = os.getenv("AI_GUEST_SESSION_SECRET", "")
    if len(value.encode("utf-8")) < 32:
        raise HTTPException(status_code=503, detail="AI usage service unavailable. Try again later.")
    return value.encode("utf-8")


@dataclass
class _Reservation:
    request: Request
    feature: str
    remaining: int


_reservation: ContextVar[_Reservation | None] = ContextVar("ai_reservation", default=None)


def _guest_session(request: Request) -> str:
    # A fallback can reserve another model invocation before the response sets
    # the cookie. Reuse the session minted earlier in this same request.
    token = getattr(request.state, "guest_ai_cookie", "") or request.cookies.get(GUEST_COOKIE, "")
    secret = _guest_secret()
    if "." in token:
        session_id, signature = token.rsplit(".", 1)
        expected = hmac.new(secret, b"cookie:" + session_id.encode(), hashlib.sha256).hexdigest()
        if 8 <= len(session_id) <= 64 and hmac.compare_digest(signature, expected):
            return session_id
    session_id = secrets.token_urlsafe(18)
    signature = hmac.new(secret, b"cookie:" + session_id.encode(), hashlib.sha256).hexdigest()
    request.state.guest_ai_cookie = f"{session_id}.{signature}"
    return session_id


def reserve_ai_request(request: Request, feature: str, units: int = 1) -> str | None:
    """Reserve request work in the shared budget before any AI dispatch."""
    user_id = _reserve_units(request, feature, units)
    _reservation.set(_Reservation(request, feature, units))
    return user_id


def reserve_model_invocation() -> None:
    """Consume a prepaid unit or reserve another before each provider attempt."""
    reservation = _reservation.get()
    if reservation is None:
        raise RuntimeError("AI model invocation requires a request reservation")
    if reservation.remaining:
        reservation.remaining -= 1
    else:
        _reserve_units(reservation.request, reservation.feature, 1)


def _reserve_units(request: Request, feature: str, units: int) -> str | None:
    if feature not in DAILY_LIMITS or not 1 <= units <= 6:
        raise ValueError("Invalid AI reservation")
    user_id = optional_user(request)
    if request.headers.get("authorization") and not user_id:
        raise HTTPException(status_code=401, detail="Invalid or expired session. Please sign in again.")
    if user_id:
        identity = f"user:{user_id}"
        identity_limit = USER_DAILY_LIMIT
        feature_limit = DAILY_LIMITS[feature]
    else:
        session_id = _guest_session(request)
        digest = hmac.new(_guest_secret(), b"identity:" + session_id.encode(), hashlib.sha256).hexdigest()
        identity = f"guest:{digest}"
        identity_limit = feature_limit = GUEST_DAILY_LIMIT
    try:
        resp = requests.post(
            f"{SUPABASE_URL}/rest/v1/rpc/reserve_ai_budget",
            headers={
                "apikey": SUPABASE_SERVICE_KEY,
                "Authorization": f"Bearer {SUPABASE_SERVICE_KEY}",
                "Content-Type": "application/json",
            },
            json={
                "p_identity": identity,
                "p_feature": feature,
                "p_units": units,
                "p_identity_limit": identity_limit,
                "p_feature_limit": feature_limit,
                "p_global_limit": GLOBAL_DAILY_LIMIT,
            },
            timeout=5,
        )
        if not resp.ok:
            raise ValueError("Budget RPC failed")
        reserved = resp.json()
        if not isinstance(reserved, bool):
            raise ValueError("Budget RPC returned an invalid result")
    except (requests.RequestException, ValueError, TypeError) as exc:
        raise HTTPException(status_code=503, detail="AI usage service unavailable. Try again later.") from exc
    if not reserved:
        raise HTTPException(status_code=429, detail="AI request limit reached. Try again tomorrow.")
    return user_id


def _validate_jwt(token: str) -> str | None:
    """Validate a Supabase JWT and return the user id, or None on failure."""
    try:
        resp = requests.get(
            f"{SUPABASE_URL}/auth/v1/user",
            headers={"apikey": SUPABASE_SERVICE_KEY, "Authorization": f"Bearer {token}"},
            timeout=15,
        )
        if not resp.ok:
            return None
        return resp.json().get("id") or None
    except Exception:  # noqa: BLE001
        return None


def require_user(request: Request) -> str:
    """Validate the Supabase JWT and return user_id — raises 401 if absent or invalid.

    Use for endpoints that are inherently identity-dependent (Match messaging,
    posting, profile management).
    """
    auth_header = request.headers.get("authorization", "")
    if not auth_header.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Log in to use this feature.")
    token = auth_header.split(" ", 1)[1]
    user_id = _validate_jwt(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Session expired. Please log in again.")
    return user_id


def optional_user(request: Request) -> str | None:
    """Return user_id if a valid JWT is present, otherwise None.

    Use for core tool endpoints (Lease Analyzer, Scam Checker, Tenant Rights)
    so anonymous visitors can use the product without signing up. AI routes
    must still call reserve_ai_request for shared guest and global limits.
    """
    auth_header = request.headers.get("authorization", "")
    if not auth_header.lower().startswith("bearer "):
        return None
    token = auth_header.split(" ", 1)[1]
    return _validate_jwt(token)


def cache_key(feature: str, *parts: str) -> str:
    normalized = "|".join(" ".join(p.lower().split()) for p in parts)
    return hashlib.sha256(f"{feature}:{normalized}".encode()).hexdigest()


def get_cached(key: str) -> Any | None:
    try:
        result = get_supabase().table("llm_cache").select("response").eq("cache_key", key).single().execute()
        return result.data["response"] if result.data else None
    except Exception:  # noqa: BLE001 — cache is best-effort
        return None


def set_cached(key: str, feature: str, response: Any) -> None:
    try:
        get_supabase().table("llm_cache").upsert(
            {"cache_key": key, "feature": feature, "response": response},
            on_conflict="cache_key",
        ).execute()
    except Exception:  # noqa: BLE001 — cache is best-effort
        pass
