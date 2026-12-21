---
name: vita-security-and-permissions
description: >-
  Apply Vita authorization, shopping visibility, and the difference between
  disabled, locked, and hidden modules. Use when adding an API route, job,
  command, widget, search provider, or any check that allows or hides data.
---

# Vita security and permissions

Read [docs/ARCHITECTURE.md](../../../docs/ARCHITECTURE.md) section 10, [docs/MODULES.md](../../../docs/MODULES.md) sections 8 and 13, and [docs/UX.md](../../../docs/UX.md) section 8.

## Checklist

1. Take the user and active household from the server session. Ignore a household id supplied by the client.
2. Declare a permission id on the module manifest.
3. Call `AuthorizationService.authorize` in the API, command dispatcher, widget provider, search provider, event subscriber, job runner, export, and `FileAsset` download.
4. Phase 1 policy allows an active household member to use permissions of enabled modules. That allow lives inside the service. Call sites still call it.
5. Shopping reads, writes, and check-offs enforce `HOUSEHOLD`, `PRIVATE`, and `SELECTED_USERS`. An invisible item is not found. The shopping service owns the rule.
6. Disabled (admin) means not available: no route data, nav, drawer, switcher, search, command, widget, or job for the people it is disabled for. Data stays. Phase 1 disable is instance-wide for the one household. Per-person admin disable is Phase 2.
7. Locked (Phase 3, that user) requires that user's PIN or password, even on an unlocked device. Hidden (Phase 3, that user) is absent from main nav, the drawer, the switcher, and default lists, and is reached only from a tucked-away private area. Hidden and Locked can combine. Neither changes other members' access.
8. Do not add food-log privacy columns, grant screens, audit-log UI, or lock UI in Phase 1.
9. Logs omit health content, passwords, tokens, and `postgresql://` or `redis://` URLs.
10. Add tests for deny paths, not only the happy path.

## Timing

Building `AuthorizationService` is Phase 1 (Wave 2). Granular admin RBAC and food-log privacy are Phase 2. Locked and Hidden are Phase 3. Do not delay the service until Phase 2, and do not build Phase 2 screens in a Phase 1 PR.

Until the service is in the tree, do not add a one-off checker inside a module. Add the Core service first.

## Anti-patterns

- "Phase 1 does not check permissions" as a reason to skip the service.
- Hiding a button and leaving the API open.
- Using `404` vs `403` to invent a new scheme. Disabled module routes stay `404`. Admin guard stays `403`. Missing shopping items the caller cannot see stay not-found.
- Treating a user's Hidden module as Disabled for the household.
- Storing PIN or password in `localStorage` or `sessionStorage`.
- A second role enum beside `User.role` and `HouseholdMember.role`.
