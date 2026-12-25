# RentPilot

RentPilot helps students renting in Chicago review lease terms and check rental listings for warning signs. It provides informational analyses, not verification of a property, landlord, or legal conclusion.

## Available flows

- **Lease Analyzer:** Upload a text-based PDF to get a summary, potential red flags, negotiation tips, a tenant-friendliness score, lease Q&A, and a move-out checklist. Scanned PDFs without extractable text are rejected.
- **Scam Detector:** Paste listing text to get a risk score, verdict, potential red flags, hidden fee warnings, and tips. A score is not proof that a listing is genuine or fraudulent.
- **Dashboard and history:** Sign in to revisit saved lease analyses and scam checks. Recent results are also stored in the browser for seven days, up to three per tool.

Lease and scam checks can be used without an account. Supabase Auth is required for the dashboard and backend saved history.

## Deferred flows

The standalone Tenant Rights chatbot and public Roommate Match flows are absent from the main navigation, homepage, footer, and dashboard. **Their direct frontend URLs and backend APIs remain accessible.** Their code and existing data are preserved. The curated rights source registry remains available for future evidence-based checks. This pass does not implement a rental verification workflow or gate deferred routes.

## Architecture

- Next.js 14, React, TypeScript, and Tailwind CSS in `frontend/`
- FastAPI and Pydantic in `backend/`
- Supabase Auth and Postgres, with schema and policies in `database/`
- Server-configured AI providers for lease, listing, and rights responses

The backend accepts anonymous lease and listing requests. Guest, authenticated, feature, and global AI usage is reserved atomically in Supabase before model work, including fallback attempts. Guests receive a signed session cookie; all backend workers must share its server-side secret and quota settings. Quota-service failures stop AI requests. The versioned Pass 8 migration is required before running this backend outside the disposable local test stack. Lease requests do not use the shared response cache. For new lease analyses, raw extracted text is returned to the current page for Q&A but is not written to backend history or new browser recent-result entries. Saved backend history is tied to authenticated accounts. Existing stored lease text has not been migrated or deleted.

Lease PDFs are limited to 8 MB, 30 pages, and 90,000 extracted characters. Each readable page is reviewed across page-labeled sections. If any page cannot be read or a limit prevents complete review, no assessment is returned; the API reports the missing coverage. OCR is not available.

## Run locally

1. Set up Supabase using `database/schema.sql`, `database/rls_policies.sql`, `database/api_protection.sql`, `database/rights_sources_seed.sql`, and the reviewed `database/migrations/20261225_pass8_authorization_shared_quotas.sql`. For an older database, review `database/manual_migration_weeks_2_to_5.sql` before applying it.
2. Copy `backend/.env.example` to `backend/.env` and supply the required values. Install `backend/requirements.txt`.
3. Copy `frontend/.env.local.example` to `frontend/.env.local` and supply the required values. Run `npm install` in `frontend/`.
4. Run `npm run backend:dev` and `npm run frontend:dev` from the repository root.

Local code checks: `npm run lint`, `npm run build`, and `npm run backend:check`. See [DEMO.md](DEMO.md) for a non-paid walkthrough and [DEPLOY.md](DEPLOY.md) for deployment configuration.

RentPilot is informational software. Verify listings, landlords, lease terms, and legal issues independently before signing or paying.
