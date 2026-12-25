# RentPilot Pass 8 — local authorization and shared quota validation

25 December 2026. Only fictional users, listings, and documents were used. The versioned migration was applied to a disposable local Supabase stack, not to production. No live AI provider was contacted.

## Changes

- `database/migrations/20261225_pass8_authorization_shared_quotas.sql`: owner-only profile SELECT; service-only legacy quota RPC and signup trigger; shared, atomic quota table and service-only reservation RPC. No data deletion or column change.
- `database/migrations/20261225_pass8_rollback.md`: migration ordering and safe rollback instructions that keep authorization restrictions in place.
- `database/rls_policies.sql`, `database/api_protection.sql`: baseline scripts aligned with the hardened profile and legacy RPC rules, including when reapplied.
- `database/proposals/ai_budget_reservation.sql`: marked the older draft as superseded.
- `backend/services/usage_service.py`: server-validated user identity or signed guest session maps to a stable opaque identity; all requests reserve against the shared identity, feature, and global limits. Fallback attempts reserve additional units. A failed reservation returns 429 or 503 before a provider call.
- `backend/services/runtime_config.py`, `backend/.env.example`, `render.yaml`: require a server-only guest session secret of at least 32 UTF-8 bytes and document shared quota settings.
- `backend/tests/test_ai_limits_and_coverage.py`, `backend/tests/test_lease_privacy.py`, `backend/tests/test_pass8_local_supabase.py`: updated mocked tests and added local Supabase regression tests.
- `backend/AI_PROVIDERS.md`, `README.md`, `DEPLOY.md`: describe current shared quota behavior and deployment ordering.

## Checks

| Check | Result |
| --- | --- |
| Apply migration to disposable local Supabase | Pass |
| Reapply migration without losing quota rows | Pass |
| Reapply baseline RLS and API scripts; rerun authorization tests | Pass |
| Two real local Auth users: owner profile read/upsert; cross-user profile read/write | Pass: own allowed, other hidden/denied |
| Direct legacy and new quota RPC calls as signed-in and anonymous user | Pass: denied |
| Legacy quota RPC as service role | Pass: allowed for compatibility |
| Deferred roommate seeker summary through backend | Pass: available without email in response |
| Backend authenticated limit and invalid JWT | Pass: 429 at limit, 401 invalid |
| Eight simultaneous OS processes sharing one guest cookie (limit five, one prior use) | Pass: four allowed, four denied |
| Fresh OS process after limit reached | Pass: denied |
| Distinct guest sessions at global limit | Pass: denied after cap |
| Real local reservation plus mocked provider timeout/fallback | Pass: second invocation reserved; 429 stopped fallback when exhausted |
| Quota-service failure and missing guest secret | Pass: 503, no AI work |
| Backend tests with local Supabase | Pass: 36 |
| Backend compile/import | Pass: 24 Python files compiled, runtime import okay |
| Frontend lint and production build | Pass |
| `git diff --check` | Pass |

## Remaining launch blockers

1. The migration and matching backend configuration still require review and application to the intended environment. Production remains unchanged. The old and new backend quota implementations must not serve public AI traffic simultaneously; drain old workers during any future rollout.
2. All workers must share the same long random `AI_GUEST_SESSION_SECRET` and identical quota settings. Clearing cookies can mint a new guest identity; the shared global cap limits total abuse but does not prove one guest equals one person.
3. Public launch still needs a privacy policy and consistent Terms, provider account retention/limit approval, fictional live-provider evaluation under a separate authorization, and production-like deployment checks. No paid fallback was enabled.

The disposable local stack was stopped after validation. No existing user data was deleted, and no production migration, paid call, commit, push, or deployment occurred.
