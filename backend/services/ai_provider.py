"""Bounded, server-configured provider dispatch for existing RentPilot AI contracts."""
import json
import os
from typing import Any

import requests
from fastapi import HTTPException
from openai import APIConnectionError, APIStatusError, APITimeoutError, OpenAI
from pydantic import BaseModel, ValidationError

from services.usage_service import reserve_model_invocation

GROQ_MODEL = "openai/gpt-oss-20b"  # 131,072 context; strict JSON schema
CLOUDFLARE_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast"  # 24,000 context
MAX_OUTPUT_TOKENS = 2500
# Conservative byte ceilings leave room for output and schema. Never truncate a prompt.
MAX_PROMPT_BYTES = {"openai": 64_000, "groq": 64_000, "cloudflare": 12_000}


def _enabled(name: str, private_document: bool) -> bool:
    if name == "openai":
        return bool(os.getenv("OPENAI_API_KEY"))
    if name == "groq":
        return (
            os.getenv("AI_GROQ_ENABLED") == "true"
            and bool(os.getenv("GROQ_API_KEY"))
            and os.getenv("GROQ_MODEL", GROQ_MODEL) == GROQ_MODEL
            and (not private_document or os.getenv("AI_GROQ_PRIVATE_DOCS_APPROVED") == "true")
        )
    if name == "cloudflare":
        model = os.getenv("CLOUDFLARE_AI_MODEL", CLOUDFLARE_MODEL)
        return (
            os.getenv("AI_CLOUDFLARE_FALLBACK_ENABLED") == "true"
            and os.getenv("AI_CLOUDFLARE_PRIVACY_APPROVED") == "true"
            and os.getenv("AI_CLOUDFLARE_APPROVED_MODEL") == model == CLOUDFLARE_MODEL
            and bool(os.getenv("CLOUDFLARE_ACCOUNT_ID"))
            and bool(os.getenv("CLOUDFLARE_API_TOKEN"))
            and (not private_document or os.getenv("AI_CLOUDFLARE_PRIVATE_DOCS_APPROVED") == "true")
        )
    return False


def _candidates(private_document: bool, prompt_bytes: int) -> list[str]:
    primary = os.getenv("AI_PRIMARY_PROVIDER", "openai").lower().strip()
    fallback = [name.strip().lower() for name in os.getenv("AI_FALLBACK_PROVIDERS", "").split(",")]
    # OpenAI is eligible only when explicitly selected as primary, never as paid fallback.
    names = [primary] + [name for name in fallback if name != "openai" and name != primary]
    return [name for name in names if _enabled(name, private_document) and prompt_bytes <= MAX_PROMPT_BYTES.get(name, 0)]


def _invoke(name: str, messages: list[dict[str, str]], schema: type[BaseModel] | None) -> str:
    if name == "cloudflare":
        model = os.getenv("CLOUDFLARE_AI_MODEL", CLOUDFLARE_MODEL)
        body: dict[str, Any] = {"messages": messages, "max_tokens": MAX_OUTPUT_TOKENS}
        if schema:
            body["response_format"] = {"type": "json_schema", "json_schema": schema.model_json_schema()}
        response = requests.post(
            f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CLOUDFLARE_ACCOUNT_ID']}/ai/run/{model}",
            headers={"Authorization": f"Bearer {os.environ['CLOUDFLARE_API_TOKEN']}"},
            json=body,
            timeout=20,
        )
        response.raise_for_status()
        result = response.json()
        if result.get("success") is False:
            raise ValueError("Cloudflare model request failed")
        content = result.get("result", {}).get("response")
        if content is None:
            raise ValueError("Empty Cloudflare model response")
        return content if isinstance(content, str) else json.dumps(content)

    if name == "groq":
        client = OpenAI(api_key=os.environ["GROQ_API_KEY"], base_url="https://api.groq.com/openai/v1", timeout=20.0, max_retries=0)
        model = GROQ_MODEL
        output_limit = {"max_completion_tokens": MAX_OUTPUT_TOKENS}
    else:
        client = OpenAI(api_key=os.environ["OPENAI_API_KEY"], timeout=20.0, max_retries=0)
        model = os.getenv("OPENAI_MODEL", "gpt-4o-mini")
        output_limit = {"max_tokens": MAX_OUTPUT_TOKENS}
    options: dict[str, Any] = {}
    if schema:
        options["response_format"] = {
            "type": "json_schema",
            "json_schema": {"name": schema.__name__, "schema": schema.model_json_schema(), "strict": False},
        }
    completion = client.chat.completions.create(
        model=model, messages=messages, **output_limit, **options,
    )
    return completion.choices[0].message.content or ""


def _retryable(exc: Exception) -> bool:
    if isinstance(exc, APIStatusError):
        return exc.status_code == 429 or exc.status_code >= 500
    if isinstance(exc, (APIConnectionError, APITimeoutError, requests.Timeout, requests.ConnectionError, TimeoutError)):
        return True
    if isinstance(exc, requests.HTTPError):
        status = exc.response.status_code if exc.response is not None else 0
        return status == 429 or status >= 500
    return isinstance(exc, (ValidationError, ValueError, json.JSONDecodeError, KeyError, IndexError, AttributeError))


def generate(
    system_prompt: str, user_prompt: str, *,
    schema: type[BaseModel] | None = None, private_document: bool = False,
) -> dict[str, Any] | str:
    messages = [{"role": "system", "content": system_prompt}, {"role": "user", "content": user_prompt}]
    prompt_bytes = sum(len(message["content"].encode("utf-8")) for message in messages)
    for name in _candidates(private_document, prompt_bytes):
        reserve_model_invocation()  # Quota failure stops dispatch; no provider call follows.
        try:
            content = _invoke(name, messages, schema)
            if schema:
                return schema.model_validate_json(content).model_dump()
            if not content.strip():
                raise ValueError("Empty model response")
            return content
        except HTTPException:
            raise
        except Exception as exc:  # noqa: BLE001 - never expose provider errors or document text
            if not _retryable(exc):
                break
            # At most one attempt per eligible provider. Do not log document content or upstream errors.
            continue
    raise HTTPException(status_code=503, detail="AI service unavailable. No assessment was made. Try again later.")
