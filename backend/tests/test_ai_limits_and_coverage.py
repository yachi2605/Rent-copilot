"""No-network checks for AI reservations and complete lease coverage."""

import os
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import fitz
import requests
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from main import app  # noqa: E402
from services import ai_provider, pdf_service, usage_service  # noqa: E402


USER_ID = "11111111-1111-1111-1111-111111111111"
SCAM_RESULT = {"scam_score": 20, "verdict": "possibly_legit", "red_flags": [], "hidden_fees": [], "tips": []}
LEASE_RESULT = {"summary": "Fictional section summary", "red_flags": [], "negotiation_tips": [], "tenant_friendly_score": 6}


class FakeBudget:
    def __init__(self):
        self.counts = {}
        self.calls = []

    def __call__(self, url, *, json, **kwargs):
        assert url.endswith("/rpc/reserve_ai_budget")
        self.calls.append(json)
        identity, feature, units = json["p_identity"], json["p_feature"], json["p_units"]
        limits = [
            ("global", json["p_global_limit"]),
            (identity, json["p_identity_limit"]),
            (f"{identity}:{feature}", json["p_feature_limit"]),
        ]
        allowed = all(self.counts.get(key, 0) + units <= limit for key, limit in limits)
        if allowed:
            for key, _ in limits:
                self.counts[key] = self.counts.get(key, 0) + units
        return SimpleNamespace(ok=True, json=lambda: allowed)


def pdf_with_pages(texts):
    document = fitz.open()
    for text in texts:
        page = document.new_page()
        if text:
            page.insert_text((20, 20), text, fontsize=4, lineheight=1)
    contents = document.tobytes()
    document.close()
    return contents


def pdf_with_scanned_page_and_footer():
    source = fitz.open()
    scanned = source.new_page()
    scanned.insert_text((72, 100), "Fictional scanned clause about entry.", fontsize=16)
    image = scanned.get_pixmap().tobytes("png")
    source.close()
    document = fitz.open()
    document.new_page().insert_text((72, 72), "Fictional readable lease page.")
    page = document.new_page()
    page.insert_image(page.rect, stream=image)
    page.insert_text((72, 750), "Page 2")
    contents = document.tobytes()
    document.close()
    return contents


class AiLimitsAndCoverageTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {"AI_GUEST_SESSION_SECRET": "fictional-local-test-secret-32-bytes-long"})
        self.env.start()
        self.addCleanup(self.env.stop)
        self.budget = FakeBudget()
        self.rpc = patch.object(usage_service.requests, "post", side_effect=self.budget)
        self.rpc.start()
        self.addCleanup(self.rpc.stop)
        self.auth = patch.object(usage_service, "_validate_jwt", side_effect=lambda token: USER_ID if token == "valid" else None)
        self.auth.start()
        self.addCleanup(self.auth.stop)
        self.client = TestClient(app)

    def test_repeated_guest_calls_are_bounded_even_when_results_are_cached(self):
        with patch.object(usage_service, "GUEST_DAILY_LIMIT", 2), \
             patch("routers.scam.get_cached", return_value=SCAM_RESULT), \
             patch("routers.scam.check_scam") as ai:
            codes = [self.client.post("/scam/check", json={"listing_text": "Fictional listing"}).status_code for _ in range(3)]
        self.assertEqual(codes, [200, 200, 429])
        ai.assert_not_called()

    def test_global_budget_blocks_new_guest_sessions(self):
        with patch.object(usage_service, "GLOBAL_DAILY_LIMIT", 1), \
             patch("routers.scam.get_cached", return_value=SCAM_RESULT):
            first = TestClient(app).post("/scam/check", json={"listing_text": "One"})
            second = TestClient(app).post("/scam/check", json={"listing_text": "Two"})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 429)

    def test_guest_fallback_reservations_share_the_same_session(self):
        with patch.object(usage_service, "GUEST_DAILY_LIMIT", 2), \
             patch.object(ai_provider, "_candidates", return_value=["groq", "cloudflare"]), \
             patch.object(ai_provider, "_invoke", side_effect=[TimeoutError(), '{"scam_score":20,"verdict":"suspicious","red_flags":[],"hidden_fees":[],"tips":[]}']) as invoke, \
             patch("routers.scam.get_cached", return_value=None), \
             patch("routers.scam.set_cached"):
            first = self.client.post("/scam/check", json={"listing_text": "Fictional fallback listing"})
            second = self.client.post("/scam/check", json={"listing_text": "Another fictional listing"})
        self.assertEqual(first.status_code, 200, first.text)
        self.assertEqual(second.status_code, 429, second.text)
        self.assertEqual(invoke.call_count, 2)
        self.assertEqual(self.budget.counts["global"], 2)
        self.assertEqual(len({call["p_identity"] for call in self.budget.calls}), 1)

    def test_supported_rights_cache_hits_and_proactive_qa_use_guest_limit(self):
        with patch.object(usage_service, "GUEST_DAILY_LIMIT", 2), \
             patch("routers.rights.select_rights_sources", return_value=[{"title": "Fictional source"}]), \
             patch("routers.rights.get_cached", return_value={
                 "answer": "Fictional answer", "state": "Illinois", "sources": [],
             }), \
             patch("routers.lease.generate_proactive_qa", return_value=[]) as qa:
            first = self.client.post("/rights/ask", json={"question": "Fictional deposit question", "state": "Illinois"})
            second = self.client.post("/lease/proactive-qa", json={"lease_text": "Fictional lease"})
            third = self.client.post("/lease/proactive-qa", json={"lease_text": "Fictional lease"})
        self.assertEqual([first.status_code, second.status_code, third.status_code], [200, 200, 429])
        self.assertEqual(qa.call_count, 1)

    def test_authenticated_exhaustion_and_quota_failure_stop_proactive_qa(self):
        headers = {"Authorization": "Bearer valid"}
        with patch("routers.lease.generate_proactive_qa") as ai, \
             patch.object(usage_service.requests, "post", return_value=SimpleNamespace(ok=True, json=lambda: False)):
            exhausted = self.client.post("/lease/proactive-qa", headers=headers, json={"lease_text": "Fictional text"})
        self.assertEqual(exhausted.status_code, 429)
        ai.assert_not_called()

        with patch("routers.lease.generate_proactive_qa") as ai, \
             patch.object(usage_service.requests, "post", side_effect=requests.ConnectionError("offline")):
            unavailable = self.client.post("/lease/proactive-qa", headers=headers, json={"lease_text": "Fictional text"})
        self.assertEqual(unavailable.status_code, 503)
        ai.assert_not_called()

    def test_missing_guest_secret_fails_closed_before_quota_rpc(self):
        with patch.dict(os.environ, {"AI_GUEST_SESSION_SECRET": ""}), \
             patch("routers.scam.get_cached", return_value=SCAM_RESULT):
            response = self.client.post("/scam/check", json={"listing_text": "Fictional listing"})
        self.assertEqual(response.status_code, 503)
        self.assertEqual(self.budget.calls, [])

    def test_request_and_pdf_size_limits_reject_before_ai(self):
        with patch("routers.lease.analyze_lease") as ai:
            body = self.client.post("/scam/check", content=b"x" * 200_001, headers={"Content-Type": "application/json"})
            oversized = self.client.post("/lease/analyze", files={"file": ("large.pdf", b"x" * (pdf_service.MAX_PDF_BYTES + 1), "application/pdf")})
            pages = self.client.post("/lease/analyze", files={"file": ("many.pdf", pdf_with_pages(["Fictional text"] * 31), "application/pdf")})
        self.assertEqual(body.status_code, 413)
        self.assertEqual(oversized.status_code, 413)
        self.assertEqual(pages.status_code, 413)
        ai.assert_not_called()

    def test_scanned_page_discloses_missing_coverage_without_assessment(self):
        with patch("routers.lease.analyze_lease") as ai:
            response = self.client.post("/lease/analyze", files={"file": ("mixed.pdf", pdf_with_pages(["Fictional rent clause", ""]), "application/pdf")})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"]["processed_pages"], [1])
        self.assertEqual(response.json()["detail"]["missing_pages"], [2])
        ai.assert_not_called()

    def test_scanned_page_with_selectable_footer_is_not_counted_as_reviewed(self):
        with patch("routers.lease.analyze_lease") as ai:
            response = self.client.post("/lease/analyze", files={"file": ("mixed.pdf", pdf_with_scanned_page_and_footer(), "application/pdf")})
        self.assertEqual(response.status_code, 422, response.text)
        self.assertEqual(response.json()["detail"]["processed_pages"], [1])
        self.assertEqual(response.json()["detail"]["missing_pages"], [2])
        self.assertNotIn("tenant_friendly_score", response.text)
        ai.assert_not_called()

    def test_extraction_timeout_returns_no_assessment(self):
        with patch.object(pdf_service, "MAX_EXTRACTION_SECONDS", -1), \
             patch("routers.lease.analyze_lease") as ai:
            response = self.client.post("/lease/analyze", files={"file": ("slow.pdf", pdf_with_pages(["Fictional page"]), "application/pdf")})
        self.assertEqual(response.status_code, 408)
        ai.assert_not_called()

    def test_last_page_clause_reaches_analysis_and_all_pages_reported(self):
        filler = "\n".join(["Fictional routine lease wording about rent and repairs."] * 110)
        texts = [filler] * 9 + [filler + "\nIMPORTANT LATE PAGE CLAUSE: no subletting permitted."]
        document = pdf_with_pages(texts)
        with patch("routers.lease.analyze_lease", return_value=LEASE_RESULT) as ai:
            response = self.client.post("/lease/analyze", files={"file": ("long.pdf", document, "application/pdf")})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertGreater(ai.call_count, 1)
        self.assertTrue(any("IMPORTANT LATE PAGE CLAUSE" in call.args[0] for call in ai.call_args_list))
        self.assertEqual(response.json()["total_pages"], 10)
        self.assertEqual(response.json()["processed_pages"], list(range(1, 11)))
        self.assertIn("Reviewed pages 1–10", response.json()["summary"])


if __name__ == "__main__":
    unittest.main()
