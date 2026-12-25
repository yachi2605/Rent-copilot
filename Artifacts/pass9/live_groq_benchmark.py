"""Six-call fictional Groq benchmark, gated on an explicit limited-data decision.

The Free plan was confirmed. Remaining quota and retention controls are unknown;
this runner accepts only the prepared fictional fixtures and stops on errors.
It never prints credentials or full model output.
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from dotenv import dotenv_values
from fastapi.testclient import TestClient

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
BACKEND = ROOT / "backend"
FIXTURES = json.loads((HERE / "fixtures.json").read_text())
MAX_CALLS = 6


def prepare_environment(local_project: Path) -> None:
    key = (dotenv_values(BACKEND / ".env").get("GROQ_API_KEY") or "").strip()
    if not key:
        raise SystemExit("Groq key missing from backend/.env")
    status = subprocess.run(
        ["npx", "--yes", "supabase@3.8.0", "status", "-o", "json"],
        cwd=local_project, capture_output=True, text=True, check=True,
    )
    local = json.loads(status.stdout)
    if not local["API_URL"].startswith("http://127.0.0.1:"):
        raise SystemExit("Refusing a non-local Supabase URL")
    os.environ.update({
        "SUPABASE_URL": local["API_URL"],
        "SUPABASE_SERVICE_KEY": local["SERVICE_ROLE_KEY"],
        "AI_GUEST_SESSION_SECRET": "fictional-pass9-only-local-session-secret-32-bytes",
        "AI_PRIMARY_PROVIDER": "groq",
        "AI_GROQ_ENABLED": "true",
        "AI_GROQ_PRIVATE_DOCS_APPROVED": "true",  # fictional test process only
        "GROQ_API_KEY": key,
        "GROQ_MODEL": "openai/gpt-oss-20b",
        "AI_FALLBACK_PROVIDERS": "",
        "AI_CLOUDFLARE_FALLBACK_ENABLED": "false",
        "OPENAI_API_KEY": "",  # paid provider is unavailable to this process
        "AI_GLOBAL_CALLS_PER_DAY": "6",
        "AI_GUEST_CALLS_PER_DAY": "6",
    })


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run-live-fictional", action="store_true")
    parser.add_argument("--free-plan-confirmed", action="store_true")
    parser.add_argument("--fictional-only-unverified-retention-accepted", action="store_true")
    parser.add_argument("--local-project", type=Path, required=True)
    args = parser.parse_args()
    if not (args.run_live_fictional and args.free_plan_confirmed and args.fictional_only_unverified_retention_accepted):
        raise SystemExit("Live benchmark disabled without fictional-only authorization and Free plan confirmation")

    prepare_environment(args.local_project)
    sys.path.insert(0, str(BACKEND))
    from main import app  # noqa: PLC0415
    from services import ai_provider, pdf_service  # noqa: PLC0415

    expected_calls = sum(
        len(pdf_service.extract_text_from_pdf((HERE / f"{case['id']}.pdf").read_bytes())["chunks"])
        for case in FIXTURES["leases"]
    ) + len(FIXTURES["listings"])
    if expected_calls != MAX_CALLS:
        raise SystemExit(f"Fixture preflight requires {expected_calls} calls, expected six")

    captured: list[dict[str, Any]] = []
    original = ai_provider._invoke
    current_case = ""

    def measured_invoke(provider: str, messages: list[dict[str, str]], schema: Any) -> str:
        if provider != "groq" or len(captured) >= MAX_CALLS:
            raise RuntimeError("Benchmark call cap or provider restriction reached")
        record: dict[str, Any] = {"fixture_id": current_case, "provider": provider, "attempt": len(captured) + 1}
        captured.append(record)  # count before any outbound request
        started = time.perf_counter()
        try:
            raw = original(provider, messages, schema)
            record["status"] = "response"
            record["raw_response"] = raw  # fictional output; stored only in restricted local file
            try:
                schema.model_validate_json(raw)
                record["schema_valid"] = True
            except Exception:
                record["schema_valid"] = False
            return raw
        except Exception as exc:
            record["status"] = type(exc).__name__
            record["upstream_status"] = getattr(exc, "status_code", None)
            raise
        finally:
            record["latency_ms"] = round((time.perf_counter() - started) * 1000)

    ai_provider._invoke = measured_invoke
    client = TestClient(app)
    # Run listings first so an unknown token-per-minute cap on the long lease
    # cannot prevent evaluation of the deliberately ambiguous listing.
    cases = [("listing", case) for case in FIXTURES["listings"]] + [("lease", case) for case in FIXTURES["leases"]]
    results = []
    for kind, case in cases:
        current_case = case["id"]
        started = time.perf_counter()
        if kind == "lease":
            pdf = HERE / f"{case['id']}.pdf"
            response = client.post("/lease/analyze", files={"file": (pdf.name, pdf.read_bytes(), "application/pdf")})
        else:
            response = client.post("/scam/check", json={"listing_text": case["text"]})
        results.append({
            "fixture_id": case["id"], "http_status": response.status_code,
            "elapsed_ms": round((time.perf_counter() - started) * 1000),
            "result": response.json() if response.status_code == 200 else None,
        })
        print(case["id"], "HTTP", response.status_code, "calls", len(captured), "elapsed_ms", results[-1]["elapsed_ms"])
        if response.status_code != 200 or any(entry.get("upstream_status") in (402, 403, 429) for entry in captured):
            print("Stopped after provider, billing, or rate-limit issue")
            break

    output = Path("/private/tmp/rp-pass9-groq-fictional-results.json")
    descriptor = os.open(output, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w") as stream:
        json.dump({"calls": captured, "cases": results}, stream, indent=2)
    print("Recorded", len(captured), "of", MAX_CALLS, "maximum calls; fictional results kept in a restricted local file")


if __name__ == "__main__":
    main()
