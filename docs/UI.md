# Vita Visual Design System

> **Status:** Foundational proposal; visual tokens and final styling require owner approval  
> **Purpose:** Define the visual language and design-token system shared by Vita and all modules.  
> **Scope:** Visual consistency and responsive design. Interaction architecture is defined in `UX.md`.

## 1. Design goals

Vita should feel calm, trustworthy, clear, modern, and welcoming. It is a health and wellness platform, but it should avoid looking like either a clinical hospital portal or a generic fitness tracker.

The design system should communicate:

- Clarity over decoration.
- Calm confidence rather than alarm.
- Useful information hierarchy.
- Consistency across independently developed modules.
- Flexible layouts for data-dense and task-oriented screens.
- Accessibility in both light and dark themes.

Do not finalize a color palette, typeface, or brand treatment until the project owner reviews visual directions and the current application is audited.

## 2. Design principles

### Consistency with room for domain identity

Global shell, typography, spacing, controls, cards, dialogs, and feedback patterns should be shared. Modules may use domain-specific imagery or restrained accent treatments, but must not create unrelated visual systems.

### Information hierarchy

Prioritize the user's current task and the most important information. Avoid excessive cards, borders, gradients, badges, or competing accent colors.

### Calm feedback

Use color and motion to communicate meaning. Reserve strong warning/error treatments for meaningful conditions. Never use color as the only indicator.

### Responsive by design

Components must adapt to narrow touch screens and wide desktop layouts. Do not treat mobile as a squeezed desktop page.

### Accessible defaults

Maintain adequate contrast, readable text, visible focus, scalable typography, and touch-friendly controls.

## 3. Design tokens

Define tokens centrally rather than hardcoding values in modules.

Token families should include:

- Color roles: background, surface, elevated surface, text, muted text, border, focus, primary action, secondary action, success, warning, danger, informational.
- Typography: font family, size scale, weight, line height, letter spacing.
- Spacing: a consistent base scale.
- Shape: corner radii and border widths.
- Elevation: restrained shadow levels.
- Motion: duration, easing, and reduced-motion behavior.
- Layout: breakpoints, content widths, navigation dimensions, and responsive gutters.
- Iconography: icon source, stroke/filled conventions, and sizing.

Use semantic tokens (for example, `surface`, `text-muted`, `action-primary`) rather than module-specific color literals. Exact token names should match the existing frontend conventions after audit.

## 4. Color and themes

Support light and dark themes. Theme selection should be consistent across the global shell and all modules.

The final palette should be evaluated for:

- Text and UI contrast.
- Data visualization legibility.
- Status differentiation.
- Color-vision accessibility.
- Image and illustration compatibility.
- Long-session comfort.

Do not assign meaning to a color without documenting it. Do not rely on red/green alone to distinguish states.

Module accent colors, if used, must be subordinate to the shared semantic palette and must not reduce contrast.

## 5. Typography

Use a readable, widely available type system suitable for dense information and long-form content. Define a consistent hierarchy for:

- Page title.
- Section heading.
- Subsection heading.
- Body.
- Supporting text.
- Labels.
- Numeric/data values.
- Code or technical metadata, if shown.

Avoid excessive font-size variation. Support browser zoom and user text scaling.

## 6. Layout and responsive behavior

Establish shared layout primitives and breakpoints based on the actual application and tested devices.

The system should define:

- Global shell dimensions.
- Content max-widths.
- Sidebar and mobile navigation behavior.
- Standard page gutters.
- Grid and widget sizing.
- Form widths and spacing.
- Modal/sheet sizing.
- Dense data layouts and safe horizontal overflow behavior.

Use content-driven breakpoints where possible. Avoid hardcoding assumptions that only fit one phone or desktop resolution.

## 7. Components and states

Every shared component should define its visual states, including where relevant:

- Default.
- Hover.
- Focus-visible.
- Active/pressed.
- Disabled.
- Loading.
- Selected.
- Invalid/error.
- Read-only.
- Restricted.

Component structure and behavioral contracts are described in `COMPONENTS.md`. This document owns the shared visual tokens and styling rules.

## 8. Data visualization and health information

Charts, measurements, trends, and progress indicators must prioritize legibility and context.

- Label units clearly.
- Provide text alternatives or summaries for charts.
- Avoid implying clinical meaning beyond the data.
- Distinguish missing data from zero.
- Avoid alarming visual treatments for ordinary variation.
- Use consistent scales and legends.
- Do not rely on color alone.

## 9. Icons and imagery

Use a consistent icon family and sizing system. Icons that perform actions need accessible labels or text alternatives. Decorative icons should not create redundant screen-reader output.

Illustrations and imagery should support comprehension and empty states. Avoid mixing unrelated illustration styles across modules.

## 10. Motion

Use motion sparingly for navigation transitions, opening/closing surfaces, state changes, and feedback. Define durations and easing centrally. Respect reduced-motion preferences and avoid animation that delays task completion.

## 11. Accessibility requirements

The design system MUST support:

- WCAG-aligned contrast targets appropriate to text and controls.
- Keyboard operation and visible focus.
- Screen-reader labels and semantic hierarchy.
- Touch targets appropriate for mobile use.
- Zoom and text scaling.
- Reduced motion.
- Non-color status cues.
- Clear validation and error messaging.

Accessibility behavior must be tested in components, not left to individual module authors.

## 12. Implementation rules

- Tokens are the source of truth for visual values.
- Shared components should use tokens.
- Modules MUST NOT fork core button, form, dialog, card, or navigation styles without an approved reason.
- New tokens require documentation and a clear use case.
- Theme changes must propagate through every module.
- Visual regression checks SHOULD cover key global components and representative module screens.

## 13. Open design decisions

The project owner should review and approve:

- Brand direction and logo treatment.
- Final light and dark palettes.
- Typeface and type scale.
- Icon library and conventions.
- Corner-radius and elevation style.
- Module accent-color policy.
- Illustration and imagery direction.
- Density options for data-heavy screens.

## 14. Related documents

- `UX.md` defines user-facing behavior and responsive navigation.
- `COMPONENTS.md` defines shared components and their interaction contracts.
- `ARCHITECTURE.md` defines platform services that provide data and state to the interface.
