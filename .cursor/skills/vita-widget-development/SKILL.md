---
name: vita-widget-development
description: >-
  Add a Vita dashboard widget that loads data through an authorized provider.
  Use when building widgets, dashboard cards, widget configuration, or
  cross-module summaries on Home.
---

# Vita widget development

Read the widget contract in [docs/MODULES.md](../../../docs/MODULES.md), dashboard behavior in [docs/UX.md](../../../docs/UX.md), and the frame rules in [docs/COMPONENTS.md](../../../docs/COMPONENTS.md).

The dashboard canvas owns placement. The module owns content and the data provider. The frame owns loading, empty, error, and restricted states.

## Checklist

1. Id is `<moduleId>.<name>` and is listed on the manifest `widgets` array.
2. Set `title`, `description`, a Lucide `icon`, and `sizes` from `sm`, `md`, `lg`.
3. Ship `configSchema`, `defaultConfig`, and `configVersion`. Old configs that fail validation are discarded.
4. Declare `permission`. The provider returns only rows `AuthorizationService` allows, including shopping visibility.
5. Call other modules through their services. Do not read their tables.
6. Render loading, empty, error, restricted, and ready. A disabled optional module omits that slice or explains it. It does not break the dashboard.
7. For this viewer, omit data from modules that are disabled for them, hidden by them, or locked and not unlocked.
8. Test an allowed row, a forbidden shopping item, and a disabled source module.

## Anti-patterns

- Querying Prisma from the widget component.
- Showing a count or title for a record the user cannot open.
- A widget-specific auth path.
- Assuming a placed widget stays allowed forever.
- Fetching another module's private repository to "just show a number".
