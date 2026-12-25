# Pass 10: evidence-first rental decision prototype

This is a runnable, isolated prototype. It does not add a route, modify the existing RentPilot app, contact an AI provider, or persist renter data. It uses the fictional sources and mocked extraction proposals in `fixtures.json`.

## Workflow

1. A renter supplies listing text, messages, and lease excerpts as separate named sources.
2. A future AI extractor may **propose** only a small schema of candidate facts: monthly rent, deposit amount, application fee, and whether a deposit is due before or after a tour. Every candidate must cite an exact quote and source ID. This prototype uses `MockExtractor` in `run_demo.py`.
3. Deterministic code admits a candidate only if its quote is an exact substring of that source and a conservative field-specific parser finds the same value in the quote. Unknown fields, mismatched amounts, conditional/negated wording, invented numbers, and model verdicts are discarded. Rejected values are never echoed in the output.
4. For each field, a disagreement between accepted sources becomes **discrepancy**. A single value supported by a lease plus at least one other source kind becomes **confirmed agreement across supplied text**. Missing or uncorroborated information becomes **unknown**. The status does not verify ownership, listing legitimacy, legal compliance, or whether anyone will honor the terms.
5. Cost arithmetic uses integer cents. It sums only agreed rent, deposit, and application-fee amounts, labels that sum a subtotal, and leaves it blank when none are agreed. It never calls the subtotal a complete first-month amount; timing and other costs may be unknown.

The fixed `listing_safety` value is `not_verified`, including when every supplied source agrees. A matching public record in a future version would likewise be evidence of a record match, not proof that the listing or person is safe.

## Example cases

- `consistent`: the fictional listing, message, and lease excerpt agree on $1,200 rent, $1,200 deposit, $35 application fee, and deposit timing. The confirmed-items subtotal is $2,435. All exact supporting quotes remain visible in the [demo result](demo_results.json).
- `conflicting_and_ambiguous`: the listing quotes $900 rent while the message and lease quote $950. Listing and message disagree on deposit timing. The only supported deposit amount is in the listing, so the comparison is unknown. The mock extractor also proposes an invented $200 deposit and `likely_scam`; both are rejected and absent from the result.

Run locally with the existing isolated Python environment:

```sh
/private/tmp/rp-pass3-py311/bin/python Artifacts/pass10/run_demo.py
/private/tmp/rp-pass3-py311/bin/python -m unittest discover -s Artifacts/pass10 -p 'test_*.py' -v
```

## Limits before app integration

The parsers intentionally accept only narrow, affirmative sentence patterns. Unrecognized lease wording stays unknown rather than being guessed. This is a prototype answer key, not a general lease parser or legal determination. A production workflow would need user review of source excerpts, more fields and syntax, support for qualified values, per-source document coverage, validation against independent records when available, and usability testing. Any live extractor must use the existing server-only provider approval gates and Pass 8 shared quotas; no private document should be sent to a provider whose retention controls are unapproved. Existing lease analysis, listing check, dashboard, history, auth, and deferred routes are untouched.

The product difference is the **comparison workflow**: it presents exact supplied evidence, computes costs, and highlights discrepancies and unanswered questions. It does not rely on a model's confidence score to label a rental safe.
