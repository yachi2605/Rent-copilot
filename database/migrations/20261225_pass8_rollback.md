# Pass 8 migration and safe rollback

Migration: `20261225_pass8_authorization_shared_quotas.sql`.

This migration changes profile SELECT RLS to owner-only, restricts direct access to the legacy usage RPC and the auth signup trigger, and adds a service-only, transactional AI budget table and RPC. It changes no existing rows or columns. The backend must use the same guest signing secret and quota settings on every worker.
The baseline `rls_policies.sql` and `api_protection.sql` are aligned with these authorization rules so reapplying either cannot reopen the two reported bugs.

## Application order for a future approved environment

1. Back up the database and review current policies, grants, functions, and application versions. Keep the backup outside the repository.
2. Apply this migration transactionally before deploying the Pass 8 backend. Existing backend calls to `increment_api_usage` still work through the service role during the transition, but old workers do not use the shared global counter. Drain them or keep AI traffic disabled during the switch; do not run a mixed public fleet.
3. Configure `AI_GUEST_SESSION_SECRET` with at least 32 random bytes, `AI_GLOBAL_CALLS_PER_DAY`, `AI_GUEST_CALLS_PER_DAY`, `AI_USER_CALLS_PER_DAY`, and `QUOTA_*` consistently on all workers. Keep keys and secrets on the server.
4. Deploy the matching backend, then run two-account Auth/RLS checks and verify budget denial, provider fail-closed behavior, and a fictional lease/listing request. Confirm deferred roommate display summaries remain available and contain no email.

## Safe rollback if the backend integration fails

1. Stop or disable AI traffic at the edge first. Do not route public AI calls to an older worker-local quota implementation.
2. Roll back the backend code/configuration or forward-fix it while AI traffic remains disabled. Keep the owner-only profile policy and legacy RPC restriction in place; reversing either would restore the security bugs.
3. Leave `ai_budget_reservations` and `reserve_ai_budget` in place. They are inert to older backend versions and contain usage counts rather than document content. This avoids deleting data. If a later reviewed migration removes them, do so only after confirming no deployed worker calls the RPC and after retaining any required audit records.
4. Restore AI traffic only after a shared, fail-closed quota path and authorization checks pass again.

The migration was applied only to a disposable local Supabase database in Pass 8. These instructions are preparation, not authorization to migrate production.
