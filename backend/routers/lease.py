import logging
import time
from typing import Any
from fastapi import APIRouter, File, Form, HTTPException, Query, Request, UploadFile

from database import get_supabase
from models.schemas import (
    LeaseAnalysisResponse, LeaseAskResponse,
    ProactiveQARequest, ProactiveQAResponse,
    LeaseAskTextRequest, LeaseAnalysisHistoryItem, LeaseAnalysisHistoryResponse, NegotiateClauseRequest,
    NegotiateClauseResponse,
)
from services.openai_service import (
    analyze_lease, answer_lease_question,
    generate_proactive_qa, generate_negotiation_email, generate_moveout_checklist,
)
from services.logging_service import log_event
from services.pdf_service import MAX_PDF_BYTES, extract_text_from_pdf
from services.usage_service import reserve_ai_request, require_user

router = APIRouter()
logger = logging.getLogger("rentpilot")
MAX_AI_CHUNKS = 6
MAX_ANALYSIS_SECONDS = 90


def _normalize_json_list(value: Any) -> list[Any]:
    return value if isinstance(value, list) else []


def _normalize_lease_history_row(row: dict[str, Any]) -> dict[str, Any]:
    result = {
        "summary": row.get("summary") or "No summary was saved for this lease yet.",
        "red_flags": _normalize_json_list(row.get("red_flags")),
        "negotiation_tips": _normalize_json_list(row.get("negotiation_tips")),
        "tenant_friendly_score": int(row.get("tenant_friendly_score") or 0),
        "extracted_text": "",
    }

    return {
        "id": str(row.get("id") or ""),
        "file_name": row.get("file_name") or "Lease document",
        "file_url": "",
        "created_at": row.get("created_at") or "",
        "result": result,
    }


@router.post("/analyze", response_model=LeaseAnalysisResponse)
async def analyze_lease_endpoint(
    request: Request,
    file: UploadFile = File(...),
):
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    contents = await file.read(MAX_PDF_BYTES + 1)
    if not contents:
        raise HTTPException(status_code=400, detail="Empty PDF file")

    extracted = extract_text_from_pdf(contents)
    if len(extracted["chunks"]) > MAX_AI_CHUNKS:
        raise HTTPException(status_code=413, detail="Lease needs too many review sections. No assessment was made.")
    # Reserve one quota unit per model call before any analysis starts.
    auth_user_id = reserve_ai_request(request, "lease", units=len(extracted["chunks"]))
    log_event(logger, "lease_analysis_requested", user_id=auth_user_id or "anonymous")
    sections = []
    started = time.monotonic()
    for chunk in extracted["chunks"]:
        if time.monotonic() - started > MAX_ANALYSIS_SECONDS:
            raise HTTPException(status_code=408, detail="Lease analysis timed out. No assessment was made.")
        sections.append(analyze_lease(chunk["text"]))
        if time.monotonic() - started > MAX_ANALYSIS_SECONDS:
            raise HTTPException(status_code=408, detail="Lease analysis timed out. No assessment was made.")
    red_flags = [flag for section in sections for flag in section.get("red_flags", [])]
    tips = list(dict.fromkeys(tip for section in sections for tip in section.get("negotiation_tips", [])))
    result = {
        "summary": (
            f"Reviewed pages 1–{extracted['total_pages']} in {len(sections)} section(s). "
            "The score is the lowest section score. "
            + " ".join(section.get("summary", "") for section in sections)
        ),
        "red_flags": red_flags,
        "negotiation_tips": tips,
        "tenant_friendly_score": min(section["tenant_friendly_score"] for section in sections),
        "total_pages": extracted["total_pages"],
        "processed_pages": extracted["processed_pages"],
    }
    result["extracted_text"] = extracted["full_text"]  # current page session for Q&A only
    log_event(
        logger,
        "lease_analysis_completed",
        user_id=auth_user_id or "anonymous",
        extracted_chars=len(extracted["full_text"]),
        processed_pages=len(extracted["processed_pages"]),
        red_flag_count=len(result.get("red_flags") or []),
        score=result.get("tenant_friendly_score"),
        authenticated=auth_user_id is not None,
    )

    if auth_user_id:
        insert_payload = {
            "user_id": auth_user_id,
            "file_name": file.filename,
            "summary": result.get("summary"),
            "red_flags": result.get("red_flags"),
            "negotiation_tips": result.get("negotiation_tips"),
            "tenant_friendly_score": result.get("tenant_friendly_score"),
        }
        try:
            get_supabase().table("lease_analyses").insert(insert_payload).execute()
        except Exception:
            log_event(logger, "lease_history_save_failed", user_id=auth_user_id)

    return result


@router.get("/history", response_model=LeaseAnalysisHistoryResponse)
async def list_lease_history(
    request: Request,
    limit: int | None = Query(default=None, ge=1, le=100),
):
    user_id = require_user(request)
    rows = (
        get_supabase()
        .table("lease_analyses")
        .select("id,file_name,created_at,summary,red_flags,negotiation_tips,tenant_friendly_score")
        .eq("user_id", user_id)
        .execute()
        .data
        or []
    )
    rows = sorted(rows, key=lambda row: row.get("created_at") or "", reverse=True)
    if limit is not None:
        rows = rows[:limit]
    return {"items": [_normalize_lease_history_row(row) for row in rows]}


@router.get("/history/{analysis_id}", response_model=LeaseAnalysisHistoryItem)
async def get_lease_history_detail(request: Request, analysis_id: str):
    user_id = require_user(request)
    row = (
        get_supabase()
        .table("lease_analyses")
        .select("id,file_name,created_at,summary,red_flags,negotiation_tips,tenant_friendly_score")
        .eq("id", analysis_id)
        .eq("user_id", user_id)
        .single()
        .execute()
        .data
    )
    if not row:
        raise HTTPException(status_code=404, detail="Lease analysis not found.")
    return _normalize_lease_history_row(row)


@router.post("/proactive-qa", response_model=ProactiveQAResponse)
async def proactive_qa_endpoint(request: Request, body: ProactiveQARequest):
    """Auto-generate 5 key Q&As from the lease — no user input required."""
    if not body.lease_text.strip():
        raise HTTPException(status_code=422, detail="Lease text is empty.")

    auth_user_id = reserve_ai_request(request, "lease_qa")
    items = generate_proactive_qa(body.lease_text)
    response = {"items": items}
    log_event(logger, "lease_proactive_qa_completed", user_id=auth_user_id or "anonymous", item_count=len(items))
    return response


@router.post("/ask-text", response_model=LeaseAskResponse)
async def ask_lease_text_endpoint(request: Request, body: LeaseAskTextRequest):
    """Answer a question using already-extracted lease text (no re-upload)."""
    if not body.lease_text.strip():
        raise HTTPException(status_code=422, detail="Lease text is empty.")
    if not body.question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")

    auth_user_id = reserve_ai_request(request, "lease_qa")
    answer = answer_lease_question(body.lease_text, body.question)
    response = {
        "answer": answer,
        "disclaimer": "AI-generated from your lease document — not legal advice.",
    }
    log_event(logger, "lease_question_answered", user_id=auth_user_id or "anonymous", answered=bool(answer))
    return response


@router.post("/negotiate-clause", response_model=NegotiateClauseResponse)
async def negotiate_clause_endpoint(request: Request, body: NegotiateClauseRequest):
    """Draft a professional negotiation email for a specific red-flag clause."""
    auth_user_id = reserve_ai_request(request, "lease_qa")
    result = generate_negotiation_email(body.clause, body.clause_text, body.explanation)
    log_event(logger, "lease_negotiation_generated", user_id=auth_user_id or "anonymous")
    return result


@router.post("/moveout-checklist")
async def moveout_checklist_endpoint(request: Request, body: ProactiveQARequest):
    """Generate a lease-specific move-out protection checklist."""
    if not body.lease_text.strip():
        raise HTTPException(status_code=422, detail="Lease text is empty.")

    auth_user_id = reserve_ai_request(request, "lease_qa")
    items = generate_moveout_checklist(body.lease_text)
    response = {"items": items}
    log_event(logger, "lease_moveout_checklist_generated", user_id=auth_user_id or "anonymous", item_count=len(items))
    return response


@router.post("/ask", response_model=LeaseAskResponse)
async def ask_lease_question_endpoint(
    request: Request,
    file: UploadFile = File(...),
    question: str = Form(...),
):
    """Answer a question about a specific lease document."""
    if not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported.")
    contents = await file.read(MAX_PDF_BYTES + 1)
    if not contents:
        raise HTTPException(status_code=400, detail="Empty PDF file")
    if not question.strip():
        raise HTTPException(status_code=400, detail="Question cannot be empty.")
    if len(question) > 2_000:
        raise HTTPException(status_code=413, detail="Question is too long.")

    extracted = extract_text_from_pdf(contents)

    lease_text = extracted["full_text"]
    reserve_ai_request(request, "lease_qa")
    answer = answer_lease_question(lease_text, question)
    response = {
        "answer": answer,
        "disclaimer": "This is AI-generated information based on your lease document, not legal advice.",
    }
    return response
