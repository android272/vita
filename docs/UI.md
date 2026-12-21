# Vita Visual Design

> **Status:** Accepted visual specification, reconciled on 2026-12-21 with the tokens already in `apps/web`.
> **Behavior:** [UX.md](UX.md). **Components:** [COMPONENTS.md](COMPONENTS.md).

## 1. Direction

Vita should feel calm, warm, and clear. It is a kitchen and household product. It should not look like a hospital portal or a generic fitness tracker.

Shared chrome, type, spacing, and controls come from this system. A module may use a Lucide icon and ordinary content. It does not invent a second palette, a second type ramp, or a second icon set.

## 2. Tokens that exist today

`apps/web/src/app/globals.css` is the source of the color roles. Tailwind CSS 4.3.5 loads them through `@theme inline`. `@vita/ui` is included with `@source`.

| Role       | CSS variable   | Light                | Dark      |
| ---------- | -------------- | -------------------- | --------- |
| Background | `--background` | `#f6f3ee` warm stone | `#1a1614` |
| Text       | `--foreground` | `#1f1a17`            | `#f3efe9` |
| Muted text | `--muted`      | `#4a433e`            | `#d2c8be` |
| Surface    | `--surface`    | `#fffdf8` sand       | `#26211e` |
| Line       | `--line`       | `#7a6e64`            | `#8a7d72` |
| Danger     | `--danger`     | `#8e1e18`            | `#e7b1a8` |
| Warning    | `--warning`    | `#6f4e00`            | `#e7c48a` |
| Success    | `--success`    | `#1a5c38`            | `#8fcbaa` |

Tailwind color utilities map those variables:

```css
--color-background: var(--background);
--color-foreground: var(--foreground);
--color-muted: var(--muted);
--color-surface: var(--surface);
--color-line: var(--line);
--color-danger: var(--danger);
--color-warning: var(--warning);
--color-success: var(--success);
```

Use `bg-background`, `text-foreground`, `text-muted`, `bg-surface`, and `border-line`. Status ink is `text-danger`, `text-warning`, and `text-success` (and the matching `border-*` utilities). Do not hardcode the hex values in a component. Danger, warning, and success are status ink for text and icons. Pair each one with words or an icon. Do not use the status color as the only signal, and do not fill a large area with it.

The font stack today is `'Segoe UI', Helvetica, Arial, sans-serif` on `--font-sans`. Keep it until a reviewed typeface replaces it in this file. Do not load a third-party font.

`:focus-visible` is a 2px foreground outline with a 2px offset. Keep visible focus. The skip link is part of the shell.

## 3. Theme: light, dark, and system

Three choices, stored as the user setting `core.theme`. That is the only key. Do not add an `appearance.theme` alias or a second theme store.

| Value    | Behavior                                                                  |
| -------- | ------------------------------------------------------------------------- |
| `system` | Default. Follow `prefers-color-scheme`, which is what the CSS does today. |
| `light`  | Stone/sand light tokens, even when the OS is dark.                        |
| `dark`   | Dark tokens from the table above, even when the OS is light.              |

Implementation shape:

- Put each palette on `:root` (light) and on `[data-theme='dark']` (dark).
- `system` sets `data-theme` from `prefers-color-scheme` and subscribes to changes.
- `light` and `dark` set `data-theme` explicitly.
- Until `data-theme` is `light` or `dark`, `@media (prefers-color-scheme: dark)` supplies the dark palette on `:root:not([data-theme='light']):not([data-theme='dark'])`. An explicit choice wins over the operating system.
- `@theme inline` keeps pointing at the same variables so utilities do not change.

The setting is not a secret. It is still a user setting, resolved by the settings contract, not a form draft. Do not store drafts or workspace JSON in `localStorage`. Do not invent a second theme store per module.

`prefers-color-scheme` remains the fallback before the user setting loads, so the first paint matches the device.

## 4. More roles, when a screen needs them

Add a semantic token to `globals.css` before using a new color. Name the role, not the module.

`danger`, `warning`, and `success` are the status roles. Each one is paired with an icon or text so color is not the only signal. `focus` can be added later if it ever differs from `foreground`.

Do not add per-module accent colors. Charts use the same roles and a legend.

Contrast for text and controls should meet WCAG AA against the paired surface. Check both themes when a token changes.

## 5. Type, space, and shape

Hierarchy is size and weight on the same family:

- Page title
- Section heading
- Body
- Support text (`text-muted`)
- Compact data and labels

Avoid a new size for every screen. Support browser zoom.

Spacing uses Tailwind's scale. Page gutters stay consistent between modules. Dense tables may tighten padding. They still use the same tokens.

Corners and borders stay quiet. The shell already uses a small radius on the skip link (`0.5rem`). Match that unless a component spec says otherwise. Shadows are rare. A surface change is usually enough.

## 6. Layout

Follow the shell in [UX.md](UX.md):

- Desktop: collapsible global navigation, module content in the remaining width.
- Phone: bottom bar with at most five global destinations, sheets for drawer and search.
- Forms: a readable measure, not the full ultra-wide window.
- Tables: on a narrow screen, stack rows or allow a labeled horizontal scroll. Do not shrink text to fit a desktop grid.

Breakpoints come from the layout, not from one phone model. Tailwind's defaults are the starting point.

## 7. Icons

**Lucide React** (`lucide-react`) is the only icon set.

- Import named icons from `lucide-react`.
- Decorative icons are `aria-hidden`.
- Icons that are the only content of a control have an accessible name.
- One stroke width and a small set of sizes (16, 20, 24). Do not mix filled icon packs.
- Manifest `icon` values are Lucide names (`book-open`, `shopping-cart`), not SVG files checked into each module.

The dependency is not in `apps/web` yet. Add it when the first icon is implemented. Do not introduce Heroicons, Font Awesome, or inline one-off SVGs for the same job.

## 8. Motion

Short transitions for open, close, and move. No animation that blocks a task. Honor `prefers-reduced-motion`.

## 9. Module rules

- Components in `@vita/ui` consume tokens. Modules compose those components ([COMPONENTS.md](COMPONENTS.md)).
- A module MUST NOT copy `globals.css` into its own palette.
- A new token needs a row in the table in section 2 and a reason.
- Theme changes are global. A module does not offer its own light/dark switch.
- Status colors always have a text or icon companion.

## 10. Accessibility

- Contrast as in section 4.
- Visible `:focus-visible`.
- Labels on inputs and icon buttons.
- Touch targets at least 44 by 44 CSS pixels for primary controls.
- Text can grow with the browser.
- Reduced motion.
- Empty, error, and restricted states have sentences, not only color.

Component behavior is tested in `@vita/ui`, not re-decided in each module.

## 11. Related documents

- [UX.md](UX.md) — when surfaces appear, including disabled, locked, and hidden.
- [COMPONENTS.md](COMPONENTS.md) — which components exist and who owns them.
- [ARCHITECTURE.md](ARCHITECTURE.md) — shell and workspace services behind the UI.
