---
name: vita-command-integration
description: >-
  Register a Vita command with the Core command registry, including context
  policy and permission checks. Use when adding a command palette action,
  aliases, or context-sensitive module commands.
---

# Vita command integration

Read the command contract in [docs/MODULES.md](../../../docs/MODULES.md) and the palette behavior in [docs/UX.md](../../../docs/UX.md).

Core discovers, matches, authorizes, and dispatches. The module supplies metadata and a handler. The UI component does not call the handler itself.

## Checklist

1. Id is `<moduleId>.<action>` and is listed on the manifest `commands` array.
2. Set `title`, `description`, `aliases`, `category`, and `contexts` (`global`, `module`, `route`, `selection`).
3. Set `permission` to an id the module declares.
4. Pick one `contextPolicy`:
   - `resolve` when the open record is unambiguous and the check passes.
   - `prompt` when the user must choose a record or fill input.
   - `unavailable` with an explanation when the command does not apply.
5. Set `confirm` for destructive actions. A fuzzy match must never run those by itself.
6. Validate input on the server. `AuthorizationService.authorize` runs before the handler.
7. Export the handler under the same id. Startup fails if the manifest and the export disagree.
8. Test resolve, prompt, unavailable, and a denied permission.

## Context example

`recipes.add-ingredient` uses the open recipe. From the recipe list it prompts. From Pantry it is unavailable and Pantry offers its own command. It does not write a recipe from another module.

## Anti-patterns

- A module-private command registry or palette.
- Executing on the client because the button was visible.
- Guessing a record when several match.
- Offering commands from a module that is disabled for this person, or from a module this user has hidden or locked and not unlocked.
- Putting the handler id only in code and not on the manifest.
