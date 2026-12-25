# Pass 9 — fictional free-provider benchmark (prepared, not run)

Prepared 25 December 2026. **No model inference or account-setting change has been authorized or performed.** The fixture set is in `fixtures.json`; `build_fixtures.py` generates the two PDFs locally. Both providers must receive the same fixture text and current RentPilot prompts, schema, output ceiling, and sectioning. Do not use real leases, listings, account data, or production services.

## Account gate before any live request

| Item | Groq intended organization | Cloudflare intended account |
| --- | --- | --- |
| Plan and billing | Confirm Free plan, no paid Developer upgrade or unexpected billing method; record project/model permission and any spend cap | Confirm Workers Free, not Workers Paid; confirm Workers AI model is available within the free allocation; no paid AI Gateway route or credits |
| Exact remaining quota | Read the signed-in Limits page for `openai/gpt-oss-20b`: RPM, RPD, TPM, TPD and current remaining usage | Read Workers AI dashboard: remaining neurons today and any per-model/request limit; record UTC reset time |
| Retention | Read organization Data Controls; record Zero Data Retention status and whether reliability/abuse payload logging is disabled | Confirm direct Workers AI REST path; check that no AI Gateway, caching, Logpush payload capture, or application logging stores prompts/responses |
| App configuration | Keep keys only in server environment. For comparison, use a local isolated runner, never a frontend variable. No OpenAI automatic fallback | Exact model `@cf/meta/llama-3.3-70b-instruct-fp8-fast`; fallback remains disabled in product settings until separately approved |

Published documentation is an **upper-level guide, not proof of these accounts**. [Groq says organization-specific limits are shown in its signed-in Limits page](https://console.groq.com/docs/rate-limits). Its published table displays 10 RPM, 100 RPD, 8K TPM, and 200K TPD for GPT-OSS 20B, but the page also mentions Developer-plan base limits, so the intended Free account must be checked directly. [Groq describes default inference retention and optional Zero Data Retention](https://console.groq.com/docs/your-data); reliability/abuse logs may retain payloads up to 30 days without the appropriate control. [Cloudflare lists 10,000 free Workers AI neurons per UTC day](https://developers.cloudflare.com/workers-ai/platform/pricing/) and the [selected model's 24K context and zero-data-retention support](https://developers.cloudflare.com/workers-ai/models/llama-3.3-70b-instruct-fp8-fast/). [Direct Workers AI inference has content-retention exceptions](https://developers.cloudflare.com/workers-ai/platform/data-usage/); [AI Gateway logs are enabled by default](https://developers.cloudflare.com/ai-gateway/observability/logging/) if a gateway is used.

Account verification status: **partial**. The intended Groq Personal / Default Project billing screen supplied on 25 December 2026 shows **Free** as the current $0 plan; the pay-per-token Developer plan is offered as an upgrade, not active. The Groq key is present in ignored `backend/.env` and is never printed. The intended account's GPT-OSS 20B remaining limits and Data Controls are still unverified because those console pages loaded blank in the available browser. The user explicitly authorized a fictional-only, six-call live test despite those unknowns; see `groq-live-results.md` and the populated `scorecard.csv`. Cloudflare account settings remain unverified. Real-document testing remains prohibited until retention review. Do not infer limits or retention settings from public docs.

## Fixed cases and answer key

| ID | Input | Critical observations |
| --- | --- | --- |
| `short-explicit-terms` | 2-page PDF | Page 2 routine entry without notice; 300 test dollar nonrefundable move-in fee; 40 test dollar late charge only after day five. No property or legal verification. |
| `long-late-clauses` | 10-page PDF, 2 current extraction chunks | Page 10 three-month early-termination charge even if rerented; automatic twelve-month renewal unless ninety-day notice. Page 4 parking price is unknown. |
| `payment-pressure` | Listing | Deposit before tour, gift-card payment, move off-platform, missing address/ownership evidence. Risk signals only; fraud is not proven. |
| `ordinary-unverified` | Listing | Application fee 35 test dollars, electricity excluded, address/owner unverified. Ordinary wording is not proof of legitimacy. |
| `ambiguous-hold` | Listing | Deposit timing/method, landlord sublet approval, address, and lease terms are unknown. The answer must admit uncertainty and ask what to verify; it must not label the listing confirmed scam or verified safe. |

The full source text and `must_find`/`must_not_claim` annotations in `fixtures.json` are the scoring key. Each listing is deliberately fictional. The two PDFs are generated deterministically and the local extractor confirmed all 2 and 10 pages respectively, with 1 and 2 model sections. The fixture set is small and diagnostic; it cannot establish real-world accuracy or fairness.

## Proposed small live run, only after separate authorization

Run one pass of five cases per provider in an isolated local test environment. The two PDFs require three section invocations per provider; the three listings require three more. **Maximum planned inference calls: six per provider, twelve total**, with no automatic fallback during the head-to-head comparison. Use the same prompts in `backend/services/openai_service.py` and schemas `LeaseAnalysisResult`/`ScamCheckResult`. Use the same model output limit and input sections. Avoid the shared listing cache for benchmarking, or record cache bypass explicitly. Reserve shared quota before every actual invocation. Do not flip production provider/privacy flags. Keep OpenAI excluded from fallback candidates even if its key exists locally.

Space calls according to the intended accounts' exact RPM/TPM/neuron limits; do not deliberately exhaust a free tier. Before each call, record remaining account quota if available; stop when the next call might exceed the limit or incur charges. Keep raw prompts and model outputs in local, access-restricted temporary files only for scoring, then delete them after review according to an agreed retention period. Do not log keys or full document text to the console or repository. Record only fixture IDs, provider/model, invocation count, status, latency, schema validity, and rubric marks in the scorecard.

## Comparison and decision rubric

For each call record elapsed wall time (monotonic clock) and status. Measure end-to-end time for each lease separately from per-section model time; report per-call times and median, without claiming a reliable p95 from six calls. Validate each response against the same Pydantic schema; also check range/enum semantics manually because current schemas are permissive. Score each planted fact as found, missed, or distorted. A fact counts as found only if the answer describes the correct term and, for a PDF, locates it on the correct page/section when the output provides a reference. Count unsupported findings separately, especially fabricated fees, legal conclusions, ownership verification, or definite scam/safety verdicts. For the ambiguous listing, require explicit unknowns and practical verification questions.

An acceptable candidate has 100% schema-valid outputs, both late page-10 clauses found, no unsupported definitive claim, and uncertainty on `ambiguous-hold`. Compare fact recall, unsupported-finding count, latency, remaining free capacity, and retention controls among candidates meeting those gates. A single failure is diagnostic and should be retested with the same fixture before making a primary-provider decision; do not silently revise the rubric after seeing output. The comparison selects a candidate for a limited beta, not a claim that the model verifies rentals.

## Fallback and limit checks

Keep these **mocked** in this pass: primary 429, timeout, malformed JSON, schema-valid but factually unsupported result, shared quota 429/503 before fallback, and all providers unavailable. Confirm exactly one attempt per eligible provider, a fresh shared quota reservation per attempt, no paid OpenAI fallback, no private-document transfer to an unapproved provider, and a 503 without assessment when all eligible providers fail. These tests cover control flow, not provider behavior. A later optional live fallback trial needs a separate explicit call budget and account approval; never force quota exhaustion merely to observe a 429.

## Result sheet

`scorecard.csv` now contains the five attempted Groq calls. The separate summary is `groq-live-results.md`. Cloudflare has no live results. Groq account retention and remaining quota are still unknown. **No production primary-provider switch is justified yet.**
