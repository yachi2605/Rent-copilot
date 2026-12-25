"""Isolated, evidence-first rental decision prototype. No network or app integration.

An extractor may suggest facts, but only deterministic parsers can admit them.
Unrecognized fields, unverifiable values, and model opinions are discarded.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from typing import Protocol


FIELDS = ("monthly_rent", "deposit_amount", "application_fee", "deposit_timing")
MONEY_FIELDS = FIELDS[:3]
SOURCE_KINDS = {"listing", "message", "lease"}
_VALUE = re.compile(r"\$\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?|\d+(?:\.\d{2})?)\s*")
_QUOTED_MONEY = {
    "monthly_rent": re.compile(r"(?:the )?monthly rent is \$\s*(?P<amount>[\d,]+(?:\.\d{2})?)\.?", re.I),
    "deposit_amount": re.compile(r"(?:the )?(?:security |holding )?deposit is \$\s*(?P<amount>[\d,]+(?:\.\d{2})?)\.?", re.I),
    "application_fee": re.compile(r"(?:the )?application fee is \$\s*(?P<amount>[\d,]+(?:\.\d{2})?)\.?", re.I),
}
_QUOTED_TIMING = re.compile(
    r"(?:the )?(?:security |holding )?deposit (?:is )?due (before|after) (?:an? )?(?:in-person )?tour\.?",
    re.I,
)


@dataclass(frozen=True)
class Source:
    id: str
    kind: str
    text: str


@dataclass(frozen=True)
class Candidate:
    source_id: str
    field: str
    value: str
    quote: str


class Extractor(Protocol):
    def extract(self, source: Source) -> list[Candidate]: ...


def _cents(number: str) -> int | None:
    try:
        amount = Decimal(number.replace(",", ""))
    except InvalidOperation:
        return None
    if amount <= 0 or amount > 1_000_000:
        return None
    return int(amount * 100)


def _quoted_value(field: str, quote: str) -> int | str | None:
    if field in MONEY_FIELDS:
        matched = _QUOTED_MONEY[field].fullmatch(quote)
        return _cents(matched.group("amount")) if matched else None
    if field == "deposit_timing":
        matched = _QUOTED_TIMING.fullmatch(quote)
        return ("before_tour" if matched.group(1).lower() == "before" else "after_tour") if matched else None
    return None


def _candidate_value(field: str, value: str) -> int | str | None:
    if field in MONEY_FIELDS:
        matched = _VALUE.fullmatch(value)
        return _cents(matched.group(1)) if matched else None
    if field == "deposit_timing" and value in {"before_tour", "after_tour"}:
        return value
    return None


def _money(cents: int) -> str:
    return f"${Decimal(cents) / 100:,.2f}"


def _display(field: str, value: int | str) -> str:
    if field in MONEY_FIELDS:
        return _money(value)
    return "Before tour" if value == "before_tour" else "After tour"


def compare(sources: list[Source], extractor: Extractor) -> dict:
    """Compare user-supplied text; no property, owner, or legal verification."""
    if not sources or len(sources) > 12 or len({s.id for s in sources}) != len(sources):
        raise ValueError("Provide 1-12 sources with distinct IDs")
    if any(s.kind not in SOURCE_KINDS or not s.id or not s.text or len(s.text) > 20_000 for s in sources):
        raise ValueError("Invalid source kind, ID, or text length")

    accepted: dict[str, list[tuple[int | str, Source, str]]] = {field: [] for field in FIELDS}
    rejected = 0
    for source in sources:
        candidates = extractor.extract(source)
        if len(candidates) > 40:
            raise ValueError("Too many extracted candidates")
        for candidate in candidates:
            if (not isinstance(candidate, Candidate)
                    or not all(isinstance(value, str) for value in
                               (candidate.source_id, candidate.field, candidate.value, candidate.quote))
                    or candidate.source_id != source.id or candidate.field not in FIELDS
                    or not candidate.quote or len(candidate.quote) > 400
                    or candidate.quote not in source.text):
                rejected += 1
                continue
            quoted = _quoted_value(candidate.field, candidate.quote)
            proposed = _candidate_value(candidate.field, candidate.value)
            if quoted is None or proposed is None or quoted != proposed:
                rejected += 1
                continue
            item = (quoted, source, candidate.quote)
            if item not in accepted[candidate.field]:
                accepted[candidate.field].append(item)

    comparisons = {}
    for field in FIELDS:
        facts = accepted[field]
        values = {value for value, _, _ in facts}
        kinds = {source.kind for _, source, _ in facts}
        if len(values) > 1:
            status = "discrepancy"
        elif len(values) == 1 and "lease" in kinds and len(kinds) >= 2:
            status = "confirmed_agreement"
        else:
            status = "unknown"
        comparisons[field] = {
            "status": status,
            "values": sorted(_display(field, value) for value in values),
            "evidence": [
                {"source_id": source.id, "source_kind": source.kind, "quote": quote,
                 "value": _display(field, value)}
                for value, source, quote in facts
            ],
        }

    confirmed_cents = {
        field: next(value for value, _, _ in accepted[field])
        for field in MONEY_FIELDS if comparisons[field]["status"] == "confirmed_agreement"
    }
    subtotal = sum(confirmed_cents.values())
    all_compared_amounts_known = len(confirmed_cents) == len(MONEY_FIELDS)
    return {
        "comparisons": comparisons,
        "costs": {
            "confirmed_monthly_rent": _money(confirmed_cents["monthly_rent"]) if "monthly_rent" in confirmed_cents else None,
            "confirmed_amounts_subtotal": _money(subtotal) if confirmed_cents else None,
            "all_three_compared_amounts_known": all_compared_amounts_known,
            "note": "Subtotal sums agreed rent, deposit and application-fee amounts only. It is not a total payable or first-month cash requirement; timing and other costs may be unknown.",
        },
        "rejected_candidate_count": rejected,
        "listing_safety": "not_verified",
        "scope_note": "Agreement compares user-supplied text only; it does not verify a listing, owner, property, or legal compliance.",
    }
