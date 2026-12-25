"""Provider policy and failover tests: no network or paid model calls."""
import os
import unittest
from unittest.mock import Mock, patch

import requests
from fastapi import HTTPException
from pydantic import BaseModel

from services import ai_provider


class _Result(BaseModel):
    answer: str


class ProviderDispatchTests(unittest.TestCase):
    def setUp(self):
        self.env = patch.dict(os.environ, {
            "AI_PRIMARY_PROVIDER": "groq",
            "AI_GROQ_ENABLED": "true",
            "GROQ_API_KEY": "fictional-test-key",
            "GROQ_MODEL": ai_provider.GROQ_MODEL,
            "AI_GROQ_PRIVATE_DOCS_APPROVED": "true",
            "AI_FALLBACK_PROVIDERS": "cloudflare",
            "AI_CLOUDFLARE_FALLBACK_ENABLED": "true",
            "AI_CLOUDFLARE_PRIVACY_APPROVED": "true",
            "AI_CLOUDFLARE_APPROVED_MODEL": ai_provider.CLOUDFLARE_MODEL,
            "CLOUDFLARE_AI_MODEL": ai_provider.CLOUDFLARE_MODEL,
            "CLOUDFLARE_ACCOUNT_ID": "fictional-account",
            "CLOUDFLARE_API_TOKEN": "fictional-test-token",
            "AI_CLOUDFLARE_PRIVATE_DOCS_APPROVED": "true",
        })
        self.env.start()
        self.addCleanup(self.env.stop)

    def _run(self):
        return ai_provider.generate("Read the fictional document", "A fictional lease", schema=_Result, private_document=True)

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke", return_value='{"answer":"ok"}')
    def test_successful_primary(self, invoke, reserve):
        self.assertEqual(self._run(), {"answer": "ok"})
        self.assertEqual(invoke.call_count, 1)
        self.assertEqual(invoke.call_args.args[0], "groq")
        self.assertEqual(reserve.call_count, 1)

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke")
    def test_primary_quota_exhaustion_falls_back_once(self, invoke, reserve):
        response = requests.Response()
        response.status_code = 429
        invoke.side_effect = [requests.HTTPError("rate limit", response=response), '{"answer":"fallback"}']
        self.assertEqual(self._run(), {"answer": "fallback"})
        self.assertEqual([call.args[0] for call in invoke.call_args_list], ["groq", "cloudflare"])
        self.assertEqual(reserve.call_count, 2)

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke", side_effect=['{"wrong":"shape"}', '{"answer":"valid"}'])
    def test_invalid_schema_falls_back(self, invoke, reserve):
        self.assertEqual(self._run(), {"answer": "valid"})
        self.assertEqual(reserve.call_count, 2)

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke", side_effect=[TimeoutError(), '{"answer":"fallback"}'])
    def test_timeout_fallback_success(self, invoke, reserve):
        self.assertEqual(self._run(), {"answer": "fallback"})

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke", side_effect=[TimeoutError(), TimeoutError()])
    def test_all_providers_unavailable(self, invoke, reserve):
        with self.assertRaises(HTTPException) as raised:
            self._run()
        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(invoke.call_count, 2)

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke", side_effect=TimeoutError())
    def test_paid_openai_fallback_is_never_selected(self, invoke, reserve):
        os.environ["AI_FALLBACK_PROVIDERS"] = "openai"
        os.environ["OPENAI_API_KEY"] = "fictional-paid-key"
        with self.assertRaises(HTTPException):
            self._run()
        self.assertEqual([call.args[0] for call in invoke.call_args_list], ["groq"])

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke")
    def test_unapproved_private_provider_receives_no_document(self, invoke, reserve):
        os.environ["AI_GROQ_PRIVATE_DOCS_APPROVED"] = "false"
        os.environ["AI_CLOUDFLARE_PRIVATE_DOCS_APPROVED"] = "false"
        with self.assertRaises(HTTPException):
            self._run()
        invoke.assert_not_called()
        reserve.assert_not_called()

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke")
    def test_cloudflare_privacy_approval_is_required_for_any_fallback(self, invoke, reserve):
        os.environ["AI_CLOUDFLARE_PRIVACY_APPROVED"] = "false"
        invoke.side_effect = TimeoutError()
        with self.assertRaises(HTTPException):
            self._run()
        self.assertEqual([call.args[0] for call in invoke.call_args_list], ["groq"])

    @patch.object(ai_provider, "reserve_model_invocation", side_effect=HTTPException(429, "limit"))
    @patch.object(ai_provider, "_invoke")
    def test_local_quota_failure_stops_before_provider(self, invoke, reserve):
        with self.assertRaises(HTTPException) as raised:
            self._run()
        self.assertEqual(raised.exception.status_code, 429)
        invoke.assert_not_called()

    @patch.object(ai_provider, "reserve_model_invocation")
    @patch.object(ai_provider, "_invoke")
    def test_context_ceiling_skips_cloudflare_without_truncation(self, invoke, reserve):
        os.environ["AI_PRIMARY_PROVIDER"] = "groq"
        with self.assertRaises(HTTPException):
            ai_provider.generate("system", "x" * 64_001, private_document=True)
        invoke.assert_not_called()

    @patch.object(ai_provider, "OpenAI")
    def test_groq_adapter_uses_chat_completions_json_schema(self, client_class):
        client_class.return_value.chat.completions.create.return_value.choices = [
            Mock(message=Mock(content='{"answer":"fictional"}')),
        ]
        content = ai_provider._invoke("groq", [{"role": "user", "content": "fictional"}], _Result)
        self.assertEqual(content, '{"answer":"fictional"}')
        self.assertEqual(client_class.call_args.kwargs["base_url"], "https://api.groq.com/openai/v1")
        options = client_class.return_value.chat.completions.create.call_args.kwargs
        self.assertEqual(options["model"], ai_provider.GROQ_MODEL)
        self.assertEqual(options["response_format"]["type"], "json_schema")

    @patch.object(ai_provider.requests, "post")
    def test_cloudflare_adapter_uses_documented_run_endpoint(self, post):
        post.return_value.json.return_value = {"success": True, "result": {"response": '{"answer":"fictional"}'}}
        content = ai_provider._invoke("cloudflare", [{"role": "user", "content": "fictional"}], _Result)
        self.assertEqual(content, '{"answer":"fictional"}')
        self.assertIn("/ai/run/@cf/meta/llama-3.3-70b-instruct-fp8-fast", post.call_args.args[0])
        self.assertEqual(post.call_args.kwargs["json"]["response_format"]["type"], "json_schema")
