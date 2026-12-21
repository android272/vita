---
name: vita-testing
description: >-
  Test Vita domain logic, module contracts, authorization, and household
  isolation. Use when adding tests, fixing a failing Vita test, or deciding
  what a module PR must cover.
---

# Vita testing

Read the testing sections of [docs/MODULES.md](../../../docs/MODULES.md) and [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md). Commands are in [README.md](../../../README.md).

From the repository root: `pnpm test` for unit tests, `pnpm test:db` for Prisma tests against PostgreSQL, `pnpm test:jobs` for BullMQ against Redis. Prefer tests that can run in Docker.

## Checklist

1. Domain rules have unit tests (nutrition math, unit conversion, shopping generation, stock deduction).
2. Manifest tests reject unknown fields, bad ids, bad versions, and duplicate permissions.
3. Enablement tests cover default-on, default-off, restart leaving an existing row alone, and `404` when a disabled module route is called.
4. `AuthorizationService` tests cover no session, disabled module, non-member, open household allow, and a shopping item the caller cannot see.
5. Household isolation tests use two households. A client-supplied household id does not widen access.
6. Cross-module tests assert the caller uses the service or event and does not write the other module's table. `shopping.item.purchased` is idempotent and honors `restockRequested`.
7. Workspace restore drops unauthorized or unknown JSON. Draft helpers do not touch `localStorage`.
8. Command tests cover `resolve`, `prompt`, `unavailable`, and confirm. Widget and search tests prove forbidden rows are absent.
9. Migration tests run `prisma migrate deploy` on a fresh database (`pnpm test:db`).

Phase 2 grant/deny RBAC gets tests when that policy exists. Phase 1 still tests the open policy and shopping visibility. Do not wait until Phase 2 to test a check that Phase 1 already calls.

## Anti-patterns

- A test that only renders a screen and never exercises the action.
- Swallowing errors so a suite stays green.
- Hitting USDA or another network service.
- Asserting on `passwordHash`, session tokens, or connection URLs.
- Deleting user rows to simulate disable.
