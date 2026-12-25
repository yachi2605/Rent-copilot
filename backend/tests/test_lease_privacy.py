"""Lease ownership and retention checks with fictional PDFs and no external calls."""

import sys
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import fitz
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from main import app  # noqa: E402
from services import usage_service  # noqa: E402


DOCUMENT_TEXT = "Fictional lease for Test Apartment. Rent is 900 credits monthly."
USER_A = "11111111-1111-1111-1111-111111111111"
USER_B = "22222222-2222-2222-2222-222222222222"


def fictional_pdf():
    document = fitz.open()
    page = document.new_page()
    page.insert_text((72, 72), DOCUMENT_TEXT)
    contents = document.tobytes()
    document.close()
    return contents


class FakeQuery:
    def __init__(self, database, table):
        assert table == "lease_analyses", f"Unexpected shared cache or table: {table}"
        self.database = database
        self.filters = {}
        self.is_single = False
        self.payload = None

    def select(self, columns):
        assert "extracted_text" not in columns and columns != "*"
        self.database.selections.append(columns)
        return self

    def insert(self, payload):
        self.payload = payload
        return self

    def eq(self, key, value):
        self.filters[key] = value
        return self

    def single(self):
        self.is_single = True
        return self

    def execute(self):
        if self.payload is not None:
            self.database.inserts.append(self.payload)
            return SimpleNamespace(data=[self.payload])
        rows = [row for row in self.database.rows if all(row.get(k) == v for k, v in self.filters.items())]
        return SimpleNamespace(data=(rows[0] if rows else None) if self.is_single else rows)


class FakeDatabase:
    def __init__(self):
        self.inserts = []
        self.selections = []
        self.rows = [
            {
                "id": "a-record", "user_id": USER_A, "file_name": "a.pdf", "file_url": "",
                "created_at": "2026-01-01T00:00:00Z", "summary": "A's fictional summary",
                "red_flags": [], "negotiation_tips": [], "tenant_friendly_score": 5,
                "extracted_text": "LEGACY PRIVATE DOCUMENT TEXT",
            },
            {
                "id": "b-record", "user_id": USER_B, "file_name": "b.pdf", "file_url": "",
                "created_at": "2026-01-02T00:00:00Z", "summary": "B's fictional summary",
                "red_flags": [], "negotiation_tips": [], "tenant_friendly_score": 6,
                "extracted_text": "ANOTHER PRIVATE DOCUMENT",
            },
        ]

    def table(self, name):
        return FakeQuery(self, name)


class LeasePrivacyTests(unittest.TestCase):
    def setUp(self):
        self.database = FakeDatabase()
        self.events = []
        self.patchers = [
            patch.dict(os.environ, {"AI_GUEST_SESSION_SECRET": "fictional-local-test-secret-32-bytes-long"}),
            patch.object(usage_service, "_validate_jwt", side_effect=lambda token: {"a": USER_A, "b": USER_B}.get(token)),
            patch("routers.lease.get_supabase", return_value=self.database),
            patch("services.usage_service.get_supabase", side_effect=AssertionError("Shared cache accessed")),
            patch.object(usage_service.requests, "post", return_value=SimpleNamespace(ok=True, json=lambda: True)),
            patch("routers.lease.analyze_lease", return_value={
                "summary": "Fictional summary", "red_flags": [], "negotiation_tips": [],
                "tenant_friendly_score": 5,
            }),
            patch("routers.lease.log_event", side_effect=lambda _logger, event, **fields: self.events.append((event, fields))),
        ]
        for patcher in self.patchers:
            patcher.start()
            self.addCleanup(patcher.stop)
        self.client = TestClient(app)

    def upload(self, token=None, claimed_user=None):
        headers = {"Authorization": f"Bearer {token}"} if token else {}
        data = {"user_id": claimed_user} if claimed_user else {}
        return self.client.post(
            "/lease/analyze", headers=headers, data=data,
            files={"file": ("private-filename.pdf", fictional_pdf(), "application/pdf")},
        )

    def test_anonymous_and_invalid_tokens_cannot_write_claimed_user_history(self):
        for token, expected in ((None, 200), ("invalid", 401)):
            with self.subTest(token=token):
                response = self.upload(token, USER_B)
                self.assertEqual(response.status_code, expected)
                if expected == 200:
                    self.assertIn("Fictional lease", response.json()["extracted_text"])
        self.assertEqual(self.database.inserts, [])

    def test_authenticated_write_uses_verified_identity_only_and_excludes_raw_text(self):
        response = self.upload("a", USER_B)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(self.database.inserts), 1)
        payload = self.database.inserts[0]
        self.assertEqual(payload["user_id"], USER_A)
        self.assertNotIn("extracted_text", payload)
        self.assertNotIn("file_url", payload)
        self.assertNotIn(DOCUMENT_TEXT, repr(payload))
        self.assertNotIn("private-filename.pdf", repr(self.events))
        self.assertNotIn(DOCUMENT_TEXT, repr(self.events))

    def test_history_reads_require_auth_and_enforce_owner(self):
        for path in ("/lease/history", "/lease/history/a-record"):
            self.assertEqual(self.client.get(path).status_code, 401)
            self.assertEqual(self.client.get(path, headers={"Authorization": "Bearer invalid"}).status_code, 401)
        headers = {"Authorization": "Bearer a"}
        listing = self.client.get("/lease/history", headers=headers)
        self.assertEqual(listing.status_code, 200)
        self.assertEqual([item["id"] for item in listing.json()["items"]], ["a-record"])
        self.assertNotIn("LEGACY PRIVATE DOCUMENT TEXT", listing.text)
        self.assertEqual(self.client.get("/lease/history/b-record", headers=headers).status_code, 404)
        own = self.client.get("/lease/history/a-record", headers=headers)
        self.assertEqual(own.status_code, 200)
        self.assertEqual(own.json()["result"]["extracted_text"], "")
        self.assertEqual(own.json()["file_url"], "")
        self.assertNotIn("LEGACY PRIVATE DOCUMENT TEXT", own.text)

    def test_unhandled_errors_do_not_echo_private_document_content(self):
        private_message = "FICTIONAL PRIVATE LEASE BODY 8223"
        with patch("routers.lease.analyze_lease", side_effect=RuntimeError(private_message)), \
             patch("main.logger.error") as log_error:
            response = self.upload()
        self.assertEqual(response.status_code, 500)
        self.assertNotIn(private_message, response.text)
        self.assertNotIn(private_message, repr(log_error.call_args))

    def test_qa_and_checklist_do_not_use_shared_cache(self):
        with patch("routers.lease.generate_proactive_qa", return_value=[]), \
             patch("routers.lease.answer_lease_question", return_value="Fictional answer"), \
             patch("routers.lease.generate_moveout_checklist", return_value=[]), \
             patch("routers.lease.generate_negotiation_email", return_value={"subject": "Subject", "body": "Body"}):
            calls = [
                self.client.post("/lease/proactive-qa", json={"lease_text": DOCUMENT_TEXT}),
                self.client.post("/lease/ask-text", json={"lease_text": DOCUMENT_TEXT, "question": "Rent?"}),
                self.client.post("/lease/moveout-checklist", json={"lease_text": DOCUMENT_TEXT}),
                self.client.post("/lease/negotiate-clause", json={"clause": "Rent", "clause_text": DOCUMENT_TEXT, "explanation": "Test"}),
                self.client.post("/lease/ask", data={"question": "Rent?"}, files={"file": ("fiction.pdf", fictional_pdf(), "application/pdf")}),
            ]
        self.assertTrue(all(response.status_code == 200 for response in calls), [response.text for response in calls])
        self.assertEqual(self.database.inserts, [])


if __name__ == "__main__":
    unittest.main()
