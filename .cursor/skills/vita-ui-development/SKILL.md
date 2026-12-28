---
name: vita-ui-development
description: >-
  Build Vita web UI with the stone/sand tokens, light/dark/system theme, Lucide
  icons, and @vita/ui. Use when changing apps/web, packages/ui, layout, theme,
  or shared visual components.
---

# Vita UI development

Read [docs/UI.md](../../../docs/UI.md), [docs/COMPONENTS.md](../../../docs/COMPONENTS.md), and [docs/UX.md](../../../docs/UX.md) before editing screens.

## Checklist

1. Use the tokens in `apps/web/src/app/globals.css`: `bg-background`, `text-foreground`, `text-muted`, `bg-surface`, `border-line`. Light stone `#f6f3ee` / sand `#fffdf8`, dark `#1a1614` / `#26211e`.
2. Theme is the user setting `core.theme`: `light`, `dark`, or `system`. `system` follows `prefers-color-scheme`. Do not add a per-module theme or an `appearance.theme` alias.
3. Icons come from `lucide-react` only. Decorative icons are `aria-hidden`. Icon-only buttons have an accessible name.
4. Put shared controls in `packages/ui`. Domain widgets stay in the module and compose those controls.
   Forms use `Form` `markerMode`: `optional`, `required`, or `none`. Mark the minority set. Keep `text-danger` for validation errors, and keep `aria-required` on required controls. Text, textarea, and select labels float: they rest inside an empty field and rise when the field is focused, filled, or autofilled.
5. Include empty, loading, error, and restricted states. Restricted copy does not describe the hidden record.
6. Keyboard focus stays visible. Primary touch targets are at least 44 by 44 CSS pixels. Honor reduced motion.
7. Phone navigation does not grow into a list of every module. Follow the drawer and pins in `docs/UX.md`.
8. Check the changed flow in both a wide window and a narrow one, and in light and dark.

## Drafts and workspace

Server `WorkspaceState` holds tabs, filters, selection, and scroll. Non-sensitive unsaved text may use `sessionStorage` at `vita.draft.<moduleId>.<draftId>`. Never `localStorage`.

## Anti-patterns

- Hex colors or a second palette inside a module.
- A new icon library or one-off SVG icon set.
- Copying `AppShellFrame` or `ModuleNav` into `apps/web`.
- Storing form drafts in `localStorage`.
- Using color as the only status.
- Building Locked or Hidden UI in Phase 1. Admin disable for the household is already Settings → Modules.
