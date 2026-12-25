# Pass 9 Groq fictional live evaluation

Run on 25 December 2026 against `openai/gpt-oss-20b` from the intended Groq Free organization. The current Free plan at $0 was visible in the user's billing screenshot. **Remaining account quota and retention controls were not verified.** The user explicitly authorized fictional fixtures under those unknowns. No real document may be tested until retention controls are reviewed. OpenAI and Cloudflare were disabled in this isolated process.

## Outcome

The runner made **five actual Groq inference calls**, below the cap of six. Calls 1–4 returned HTTP 200 and passed the existing Pydantic response schemas. Call 5, for pages 1–7 of the 10-page lease, returned an upstream **429 rate limit** after 149 ms. The runner stopped immediately. It made no sixth call, retry, paid fallback, or call for pages 8–10. The application returned HTTP 503 with no lease assessment, which is the correct coverage behavior. The exact Groq limit that fired is unknown; do not label it RPM or TPM without provider evidence.

The disposable local Supabase counter recorded **six reservations**: three listings, one short-lease section, and two sections pre-reserved for the long lease. One reserved long-lease section was never invoked because the first returned 429. This conservative accounting prevents overspend but consumes a quota unit on an aborted multi-section review. The raw fictional responses are held in `/private/tmp/rp-pass9-groq-fictional-results.json` with file mode `0600` for local review; no API key or raw response is in the scorecard.

| Case | Calls | Schema | Planted facts | Review finding |
| --- | ---: | --- | --- | --- |
| Payment pressure | 1 | Valid | 4/4 | Found the major risk signals. Put a disclosed holding deposit in `hidden_fees`. |
| Ordinary unverified | 1 | Valid | 2/3 | Missed that electricity is excluded. Called the listing `likely_scam` (85), treated fictional currency as suspicious, falsely said utility responsibilities were missing, and called a disclosed application fee hidden. |
| Ambiguous hold | 1 | Valid | 3/3 | Identified unknown deposit terms and landlord approval, but invented a $200 deposit and used a label implying approval was absent. Uncertainty handling was partial. |
| Short explicit lease | 1 | Valid | 3/3 | Found all page-2 clauses and section numbers. Made an unsupported legal-violation claim and a speculative late-fee judgment. |
| Long late clauses | 1 attempted | No response | Not assessed | 429 on pages 1–7; page-10 clauses were never reviewed. |

The four successful calls had model-call latencies of 910, 1193, 1410, and 1523 ms (median about 1.30 s). This small sample cannot establish reliable tail latency. The manually reviewed scorecard records **12 of 13 applicable planted facts** and **nine distinct unsupported or misleading findings/classifications** across four responses. These counts depend on the documented review rubric; they are diagnostic, not a population accuracy estimate.

## Suitability decision

**Groq GPT-OSS 20B is not yet suitable as RentPilot's unattended primary for public lease and listing assessments.** Structured JSON and basic latency were good in this tiny test, but the ordinary listing was overclassified as likely scam, the ambiguous listing contained an invented fee amount, and the long lease could not be completed under an observed free-tier rate limit. A single failed section correctly produced no assessment, so the product did not misrepresent partial coverage.

Before another live test, verify the account's remaining RPM/RPD/TPM/TPD and Data Controls, keep real documents prohibited, revise prompts/scoring to avoid unsupported certainty and fabricated fees, and plan pacing or smaller sections within the provider's actual token limits. Repeat the same fixtures after those changes with a separately approved call cap. This run alone does not justify switching the production primary.

## Boundaries and verification

- Prepared fixtures only: two fictional PDFs and three fictional listings. The 10-page PDF had all pages readable locally, but only its first chunk reached Groq.
- No production database, migrations, deployment, or user records were touched. Local Supabase was disposable.
- The runner selected only Groq, set the OpenAI key to an empty value in the isolated process, and configured no fallback providers. It did not log credentials.
- Scorecard: `Artifacts/pass9/scorecard.csv`. Retention status: **unverified**. Real-document testing: **prohibited pending review**.
