# RentPilot — deployment configuration

RentPilot has a Next.js frontend, FastAPI backend, Supabase Auth/Postgres, and server-configured AI providers. Hosting plans and usage costs depend on current provider terms and traffic; this document does not assume a fixed monthly cost.

## Database

For a new Supabase database, review and apply these files in order:

1. `database/schema.sql`
2. `database/rls_policies.sql`
3. `database/api_protection.sql`
4. `database/rights_sources_seed.sql`
5. `database/migrations/20261225_pass8_authorization_shared_quotas.sql` (review and approve first)

For an existing database, review `database/manual_migration_weeks_2_to_5.sql` against its current schema before applying it. Preserve existing records and policies.

## Backend

`render.yaml` describes the FastAPI service. Set `OPENAI_API_KEY`, `OPENAI_MODEL`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `AI_GUEST_SESSION_SECRET` (at least 32 UTF-8 bytes, identical on every worker), and `FRONTEND_ORIGIN` in the deployment environment. Keep the Supabase service key and guest secret on the backend. `FRONTEND_ORIGIN` must match the deployed frontend origin for browser requests. Review and apply the Pass 8 migration before starting this backend; absent shared quota RPCs cause AI requests to fail closed.

## Frontend

Build from `frontend/`. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_BACKEND_URL`. Configure the frontend URL in Supabase Auth's Site URL and allowed redirect URLs.

## Request-cost behavior

Lease and scam endpoints accept anonymous requests. The backend reserves authenticated, guest, feature, and global daily limits atomically in Supabase; a reservation failure returns 503 before AI work. Guest sessions default to 8 AI calls per day, authenticated feature limits use the `QUOTA_*` values, and the deployment-wide default is 200 calls per day. Lease review reserves one call per document section; fallback attempts reserve another unit, and cache hits also consume a request reservation. Lease requests bypass the shared response cache to avoid retaining private document content. All workers need identical limit settings and the same guest secret. Clearing cookies can start a new guest session, so the global cap remains important. Browsers that block third-party cookies may not retain the guest session.

AI request bodies, PDF size, page count, extracted text, PDF extraction time, model call time, and multi-section analysis time are bounded in code. Documents with unreadable pages or exceeded limits receive no assessment. OCR is not configured.

## Pass 0 visibility

The standalone Tenant Rights and public Roommate Match flows are hidden from the main navigation, homepage, footer, and dashboard. Their direct URLs and backend APIs remain accessible. No route gate, database migration, or backend behavior change is part of this cleanup.

Run local checks with `npm run lint`, `npm run build`, and `npm run backend:check` before deployment. Live smoke checks use a running backend and Supabase; the current smoke script contains a stale anonymous-login expectation and should be reviewed separately.
