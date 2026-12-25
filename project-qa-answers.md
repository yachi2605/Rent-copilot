# RentSafe (RentPilot) — Project Q&A

## 1. What problem does this project solve?

Renting is one of the highest-stakes, lowest-guidance transactions a student or early-career renter makes. Leases are long, legally dense documents most people sign without reading closely. Rental scams are common and hard to spot in the moment. Tenant rights vary by state and are scattered across statutes nobody has time to read. Finding a compatible roommate is mostly guesswork on Facebook groups and Craigslist.

RentSafe bundles four of these high-friction jobs into one free, no-login-required product: a lease analyzer that flags risky clauses and scores tenant-friendliness, a scam detector that scores rental listings before money changes hands, a tenant rights bot that answers questions with cited sources instead of guessing, and a roommate matcher with explainable compatibility scores. The core AI tools work anonymously — accounts are only needed for persistent history and the social features of roommate matching — so the product removes the biggest barrier (signup friction) for the moment a renter actually needs help.

## 2. Why did I choose this tech stack?

- **Next.js 14 (App Router) + TypeScript + Tailwind** — fast to ship a multi-page product solo, server components keep the anonymous-first pages lightweight, and Tailwind kept styling consistent across four distinct feature areas without a design system overhead.
- **FastAPI + Pydantic** — I needed structured, validated request/response models around OpenAI calls (red flags, scores, match factors), and Pydantic made schema validation and OpenAI structured outputs work together cleanly. FastAPI's async support also mattered for I/O-bound calls to OpenAI and Supabase.
- **Supabase (Auth + Postgres + RLS)** — gave me managed auth, a real relational database, and row-level security in one free-tier service, which avoided building auth from scratch and let me enforce data access rules at the database layer instead of only in application code.
- **OpenAI structured outputs** — the product's value is turning unstructured text (leases, listings, legal questions) into structured, actionable data (risk scores, red flags, citations). Structured outputs made that reliable instead of parsing free-form text.
- **Vercel + Render, free tiers** — this was a self-funded student project, so the constraint was $0/month infrastructure with the only real cost being OpenAI usage, which I capped with per-user daily quotas. Vercel/Render/Supabase free tiers made that possible while still being production-grade enough for a real campus pilot.

## 3. How does the project work internally?

High level flow: Browser → Next.js frontend (Vercel) → Supabase Auth for session state → FastAPI backend (Render) → Supabase Postgres for data, OpenAI for analysis.

Key internal design decisions:

- **Anonymous-first backend**: core AI endpoints use an `optional_user()` dependency that returns a user ID or `None` without ever blocking the request. Quota enforcement (`enforce_quota()`) only applies when a user is authenticated; anonymous users are only rate-limited upstream by OpenAI and by response caching.
- **Content-hash caching**: every AI request is keyed on a SHA-256 hash of its input. Identical lease text or listing text returns a cached result instantly with no OpenAI spend, which controls cost under repeat/abusive traffic without needing per-IP rate limiting (deliberately avoided since campuses share IPs).
- **Feature pipelines** all follow the same shape: extract/validate input → check cache → call OpenAI for structured output → persist to Supabase if logged in, or to `localStorage` (7-day TTL, 3-item cap) if anonymous. For example, the lease analyzer extracts PDF text with PyMuPDF, scrubs PII, then sends it to OpenAI for red flags, a tenant-friendliness score, and negotiation tips.
- **Grounded rights bot**: rather than letting the LLM answer freely, the backend first checks whether the user's state is in a curated coverage list, pulls matching legal sources from a Supabase-backed rights registry, and passes those sources to OpenAI as grounding context — enabling citations and a hard refusal when coverage doesn't exist, instead of a hallucinated answer.
- **Explainable matching**: roommate compatibility isn't a black-box embedding score — it's computed from structured signals (budget, move-in timing, AC/smoking/schedule preferences) so the app can show per-factor reasoning alongside the score. Contact details stay redacted in posts and chat until both parties agree to reveal them.
- **RLS at the database layer**: Supabase row-level security policies enforce that users can only access their own history, posts, and matches, so authorization isn't solely dependent on backend application logic.

## 4. What challenges did I face, and how did I solve them?

- **Balancing openness with cost control.** Making the AI tools anonymous-first was a deliberate product decision, but it created an abuse surface — anyone could hammer the endpoints with no login. I solved this with SHA-256 content-hash caching (repeat inputs are free) plus relying on OpenAI's own upstream rate limits, instead of IP-based limiting, which would have falsely throttled entire campuses sharing a NAT'd IP.
- **Preventing hallucinated legal advice.** An LLM asked generic tenant-rights questions will confidently answer outside its actual knowledge, which is dangerous for a product giving legal guidance. I addressed this by narrowing launch coverage to a small set of states, building a curated legal source registry in Supabase, and forcing retrieval-then-generation: the bot only answers with sources it actually retrieved, and refuses outright when a state isn't covered.
- **PII and trust/safety in a two-sided marketplace.** Roommate matching involves real contact information and real listings, so I had to add PII scrubbing on lease uploads, prompt-injection protection on scam-check inputs (since that input is arbitrary pasted text), contact redaction in posts/chat until mutual reveal, and report/moderation endpoints — all added in a dedicated hardening phase (Week 2 of the build) after the initial matching MVP was working.
- **Running a real product on $0 infrastructure.** Free-tier Render sleeps after 15 minutes idle, adding ~30s cold-start latency — acceptable for a campus pilot but a real UX tradeoff I had to explicitly accept rather than solve, documented in the deploy notes.
- **Environment/dependency drift during development.** The backend's committed virtualenv didn't match the Python version needed to run the project locally, which caused install failures; I resolved it by pinning to a specific Python 3.12 environment for local development.

## 5. If I had more time, what would I have included?

- Automated regression coverage for the matching flow (form validation and auth checks) — currently marked as backlog and untested beyond manual QA.
- Backfilling and verifying normalized city/state values on older `space_posts`/`seeker_posts` rows, since normalization was added after initial data existed.
- Expanding tenant rights coverage beyond California and Illinois, which is the single biggest limiter on the rights bot's usefulness.
- A production-grade demo video and a full end-to-end smoke test run against the deployed frontend/backend with real users on both desktop and mobile, both still open items.
- Moving off Render's free tier (or adding a keep-alive) to remove the cold-start delay for real users.
- Deeper analytics on which red flags/scam signals actually drive user trust or conversion, beyond the lightweight hooks currently in place.
