"""Optional Pass 8 integration tests against disposable local Supabase only.

Set PASS8_LOCAL_SUPABASE_URL, PASS8_LOCAL_ANON_KEY, and
PASS8_LOCAL_SERVICE_KEY from `supabase status -o json` for the local stack.
No AI provider is called.
"""
from __future__ import annotations

import os
import subprocess
import sys
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import requests
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import BaseModel
from starlette.requests import Request

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import database  # noqa: E402
from main import app  # noqa: E402
from services import ai_provider, usage_service  # noqa: E402


API = os.getenv("PASS8_LOCAL_SUPABASE_URL", "")
ANON = os.getenv("PASS8_LOCAL_ANON_KEY", "")
SERVICE = os.getenv("PASS8_LOCAL_SERVICE_KEY", "")
READY = all((API.startswith("http://127.0.0.1:"), ANON, SERVICE))
TEST_SECRET = "fictional-pass8-guest-session-secret-32-bytes"


class FictionalAnswer(BaseModel):
    answer: str


def headers(key: str, token: str | None = None) -> dict[str, str]:
    return {"apikey": key, "Authorization": f"Bearer {token or key}", "Content-Type": "application/json"}


def request_for(token: str | None = None, cookie: str | None = None) -> Request:
    values = []
    if token:
        values.append((b"authorization", f"Bearer {token}".encode()))
    if cookie:
        values.append((b"cookie", f"{usage_service.GUEST_COOKIE}={cookie}".encode()))
    return Request({"type": "http", "method": "POST", "path": "/scam/check", "headers": values})


def reserve_in_new_process(cookie: str, guest_limit: int = 5) -> tuple[int, str]:
    code = """
import os, sys
from starlette.requests import Request
from fastapi import HTTPException
sys.path.insert(0, os.environ['PASS8_BACKEND_PATH'])
from services import usage_service as u
u.GUEST_DAILY_LIMIT = int(os.environ['PASS8_GUEST_LIMIT'])
u.GLOBAL_DAILY_LIMIT = 200
r = Request({'type':'http','method':'POST','path':'/scam/check','headers':[(b'cookie', ('rp_guest_ai_session=' + os.environ['PASS8_COOKIE']).encode())]})
try:
    u.reserve_ai_request(r, 'scam')
    print('200')
except HTTPException as exc:
    print(exc.status_code)
"""
    env = {
        **os.environ,
        "SUPABASE_URL": API,
        "SUPABASE_SERVICE_KEY": SERVICE,
        "AI_GUEST_SESSION_SECRET": TEST_SECRET,
        "PASS8_BACKEND_PATH": str(Path(__file__).resolve().parents[1]),
        "PASS8_COOKIE": cookie,
        "PASS8_GUEST_LIMIT": str(guest_limit),
    }
    process = subprocess.Popen([sys.executable, "-c", code], env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    output, error = process.communicate(timeout=25)
    return process.returncode, output.strip() if process.returncode == 0 else error[-300:]


@unittest.skipUnless(READY, "disposable local Supabase variables not configured")
class LocalSupabasePass8Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.config = [
            patch.object(usage_service, "SUPABASE_URL", API),
            patch.object(usage_service, "SUPABASE_SERVICE_KEY", SERVICE),
            patch.dict(os.environ, {"AI_GUEST_SESSION_SECRET": TEST_SECRET}),
        ]
        for item in cls.config:
            item.start()
        cls.users = []
        for label in ("a", "b"):
            email = f"fictional-pass8-{label}-{uuid4().hex[:12]}@example.test"
            created = requests.post(API + "/auth/v1/admin/users", headers=headers(SERVICE), json={
                "email": email, "password": "fictional-pass8-password", "email_confirm": True,
            }, timeout=20)
            assert created.status_code in (200, 201), created.status_code
            login = requests.post(API + "/auth/v1/token?grant_type=password", headers=headers(ANON), json={
                "email": email, "password": "fictional-pass8-password",
            }, timeout=20)
            assert login.status_code == 200, login.status_code
            cls.users.append((created.json()["id"], login.json()["access_token"], email))

    @classmethod
    def tearDownClass(cls):
        for item in reversed(cls.config):
            item.stop()

    def test_profiles_are_owner_only_and_other_user_email_is_hidden(self):
        (a, token_a, email_a), (b, _, email_b) = self.users
        own = requests.get(API + f"/rest/v1/profiles?select=id,email&id=eq.{a}", headers=headers(ANON, token_a), timeout=20)
        other = requests.get(API + f"/rest/v1/profiles?select=*&id=eq.{b}", headers=headers(ANON, token_a), timeout=20)
        self.assertEqual(own.status_code, 200)
        self.assertEqual(own.json()[0]["email"], email_a)
        self.assertEqual(other.status_code, 200)
        self.assertEqual(other.json(), [])
        self.assertNotIn(email_b, other.text)
        own_upsert = requests.post(API + "/rest/v1/profiles?on_conflict=id", headers={
            **headers(ANON, token_a), "Prefer": "resolution=merge-duplicates,return=representation",
        }, json={"id": a, "email": email_a, "full_name": "Fictional A", "tos_accepted": True}, timeout=20)
        self.assertIn(own_upsert.status_code, (200, 201), own_upsert.text[:150])
        self.assertEqual(own_upsert.json()[0]["id"], a)
        forged = requests.patch(API + f"/rest/v1/profiles?id=eq.{b}", headers=headers(ANON, token_a), json={"full_name": "Forged"}, timeout=20)
        self.assertTrue(forged.status_code in (200, 204))
        self.assertEqual(forged.text, "")

    def test_deferred_roommate_summary_still_works_without_exposing_email(self):
        b, _, email_b = self.users[1]
        post = requests.post(API + "/rest/v1/seeker_posts", headers={**headers(SERVICE), "Prefer": "return=representation"}, json={
            "seeker_id": b, "city": "Chicago", "state": "IL", "budget_min": 800,
            "budget_max": 1200, "lease_duration": "flexible", "bio": "Fictional student looking for a room.",
        }, timeout=20)
        self.assertIn(post.status_code, (200, 201), post.text[:150])
        with patch.object(database, "SUPABASE_URL", API), \
             patch.object(database, "SUPABASE_SERVICE_KEY", SERVICE), \
             patch.object(database, "supabase", None):
            response = TestClient(app).get(f"/match/seekers/{post.json()[0]['id']}")
        self.assertEqual(response.status_code, 200, response.text[:200])
        self.assertEqual(response.json()["seeker"]["id"], b)
        self.assertNotIn("email", response.json()["seeker"])
        self.assertNotIn(email_b, response.text)

    def test_legacy_and_new_rpc_reject_direct_users(self):
        (_, token_a, _), (b, _, _) = self.users
        old_args = {"p_user_id": b, "p_feature": "lease"}
        for key, token in ((ANON, token_a), (ANON, ANON)):
            old = requests.post(API + "/rest/v1/rpc/increment_api_usage", headers=headers(key, token), json=old_args, timeout=20)
            self.assertIn(old.status_code, (401, 403, 404))
            new = requests.post(API + "/rest/v1/rpc/reserve_ai_budget", headers=headers(key, token), json={
                "p_identity": f"user:{b}", "p_feature": "lease", "p_units": 1,
                "p_identity_limit": 2, "p_feature_limit": 2, "p_global_limit": 200,
            }, timeout=20)
            self.assertIn(new.status_code, (401, 403, 404))
        service_old = requests.post(API + "/rest/v1/rpc/increment_api_usage", headers=headers(SERVICE), json={
            "p_user_id": self.users[0][0], "p_feature": "lease",
        }, timeout=20)
        self.assertEqual(service_old.status_code, 200)

    def test_authenticated_backend_reservation_uses_jwt_owner_and_exhausts(self):
        a, token_a, _ = self.users[0]
        with patch.object(usage_service, "DAILY_LIMITS", {**usage_service.DAILY_LIMITS, "scam": 2}), \
             patch.object(usage_service, "USER_DAILY_LIMIT", 2), \
             patch.object(usage_service, "GLOBAL_DAILY_LIMIT", 200):
            self.assertEqual(usage_service.reserve_ai_request(request_for(token_a), "scam"), a)
            self.assertEqual(usage_service.reserve_ai_request(request_for(token_a), "scam"), a)
            with self.assertRaises(HTTPException) as exhausted:
                usage_service.reserve_ai_request(request_for(token_a), "scam")
            self.assertEqual(exhausted.exception.status_code, 429)
            with self.assertRaises(HTTPException) as invalid:
                usage_service.reserve_ai_request(request_for("invalid-token"), "scam")
            self.assertEqual(invalid.exception.status_code, 401)

    def test_guest_limit_is_shared_across_concurrent_workers_and_restart(self):
        # One parent reservation issues the signed cookie; new OS processes
        # must all resolve it to the same opaque, HMAC-derived DB identity.
        with patch.object(usage_service, "GUEST_DAILY_LIMIT", 5), patch.object(usage_service, "GLOBAL_DAILY_LIMIT", 200):
            first_request = request_for()
            self.assertIsNone(usage_service.reserve_ai_request(first_request, "scam"))
        cookie = first_request.state.guest_ai_cookie
        with ThreadPoolExecutor(max_workers=8) as pool:
            results = list(pool.map(lambda _: reserve_in_new_process(cookie), range(8)))
        self.assertEqual([code for code, _ in results], [0] * 8, results)
        outcomes = [outcome for _, outcome in results]
        self.assertEqual(outcomes.count("200"), 4, outcomes)
        self.assertEqual(outcomes.count("429"), 4, outcomes)
        self.assertEqual(reserve_in_new_process(cookie), (0, "429"))

    def test_budget_service_failure_stops_before_model(self):
        with patch.object(usage_service.requests, "post", side_effect=requests.ConnectionError("offline")):
            with self.assertRaises(HTTPException) as failed:
                usage_service.reserve_ai_request(request_for(), "scam")
        self.assertEqual(failed.exception.status_code, 503)

    def test_fallback_consumes_shared_quota_and_stops_when_exhausted(self):
        with patch.object(usage_service, "GUEST_DAILY_LIMIT", 2), \
             patch.object(usage_service, "GLOBAL_DAILY_LIMIT", 200), \
             patch.object(ai_provider, "_candidates", return_value=["groq", "cloudflare"]), \
             patch.object(ai_provider, "_invoke", side_effect=[TimeoutError(), '{"answer":"fictional"}']) as invoke:
            usage_service.reserve_ai_request(request_for(), "scam")
            answer = ai_provider.generate("fictional", "fictional listing", schema=FictionalAnswer)
        self.assertEqual(answer, {"answer": "fictional"})
        self.assertEqual(invoke.call_count, 2)

        with patch.object(usage_service, "GUEST_DAILY_LIMIT", 1), \
             patch.object(usage_service, "GLOBAL_DAILY_LIMIT", 200), \
             patch.object(ai_provider, "_candidates", return_value=["groq", "cloudflare"]), \
             patch.object(ai_provider, "_invoke", side_effect=TimeoutError()) as invoke:
            usage_service.reserve_ai_request(request_for(), "scam")
            with self.assertRaises(HTTPException) as exhausted:
                ai_provider.generate("fictional", "fictional listing", schema=FictionalAnswer)
        self.assertEqual(exhausted.exception.status_code, 429)
        self.assertEqual(invoke.call_count, 1)

    def test_global_limit_blocks_distinct_guest_sessions(self):
        current = requests.get(API + "/rest/v1/ai_budget_reservations?select=used&scope=eq.global&subject=eq.all", headers=headers(SERVICE), timeout=20)
        self.assertEqual(current.status_code, 200)
        used = current.json()[0]["used"] if current.json() else 0
        with patch.object(usage_service, "GLOBAL_DAILY_LIMIT", used + 1):
            usage_service.reserve_ai_request(request_for(), "rights")
            with self.assertRaises(HTTPException) as exhausted:
                usage_service.reserve_ai_request(request_for(), "rights")
        self.assertEqual(exhausted.exception.status_code, 429)


if __name__ == "__main__":
    unittest.main()
