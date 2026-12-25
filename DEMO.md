# RentPilot — local walkthrough

This walkthrough uses the current main experience. It does not require seeded roommate data or a paid AI response to check route availability.

## Start locally

Configure the environment variables described in [README.md](README.md), then run the backend and frontend in separate terminals:

```bash
npm run backend:dev
npm run frontend:dev
```

## Non-paid route checks

- Open `/`, `/lease-analyzer`, `/scam-checker`, `/login`, and `/signup`.
- Open `/dashboard` while signed out and confirm that it sends you to login.
- Open `/history/leases` and `/history/scams`; each supports local recent results for anonymous visitors and saved history for signed-in users.
- Confirm that the shared navigation, homepage, footer, and dashboard contain no Tenant Rights or Roommate Match promotion.

The standalone `/tenant-rights` and `/match` routes, their subroutes, and their backend APIs **remain accessible by direct URL**. They are deferred from the main experience, not disabled or deleted. Existing match records and the rights source registry remain in place.

## Optional manual feature walkthrough

These steps can invoke paid AI calls and are **not** part of non-paid verification:

1. Upload a text-based lease PDF on `/lease-analyzer` and review the summary, flags, score, Q&A, and checklist.
2. Paste a rental listing on `/scam-checker` and review the risk signals. Example inputs are illustrations, not verified properties or expected verdicts.
3. Sign in to revisit saved analyses and checks in `/dashboard` and the history pages.

`backend/scripts/smoke_test.py` calls a running backend and Supabase. Its login expectation for anonymous scam checks is stale; do not use an all-pass result as a gate until that script is updated in a separate pass.
