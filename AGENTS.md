# AGENTS.md

## Project Overview
Vita is a self-hosted personal kitchen and health platform (myvita.dev). It centers on recipes, pantry inventory, meal planning, shopping lists, and food logging, with optional wellness modules. All data stays under the user’s control. The architecture is designed so new modules (and eventually plugins) can be added while sharing a single central database.

## Core Principles
- User owns and controls all data.
- Modules access shared data through a clear service layer (no data silos).
- Strong multi-layer privacy: module permissions, admin access control, password-locked modules, and hidden modules.
- Self-hosted first. No required cloud account or external service.
- Kitchen features must remain useful even if every health module is disabled.

## Tech Stack
- Backend: NestJS + TypeScript + Prisma
- Database: PostgreSQL (single source of truth)
- Cache / Jobs: Redis + BullMQ
- Auth: SuperTokens (self-hosted) or equivalent
- Web: Next.js (App Router) + Tailwind
- Mobile / Desktop: Flutter (one codebase)
- Monorepo: Turborepo + pnpm
- Deployment: Docker + Docker Compose
- Images: GitHub Container Registry (GHCR)

## Folder Structure
- `/apps/api` — NestJS backend
- `/apps/web` — Next.js frontend
- `/apps/mobile` — Flutter app
- `/packages/` — shared packages (core, ui, types, individual modules)
- `/docs` — design documents and guides
- Root: docker-compose.yml, README.md, AGENTS.md

## Architecture Rules
- All modules go through a shared service / repository layer to access data.
- Modules declare the permissions they need.
- Feature flags control which modules are enabled.
- Prefer extending shared entities over creating private data stores.
- Design new modules so they could later be extracted as plugins.

## Coding Rules
- Write clear, readable TypeScript with explicit types.
- Prefer small functions and explicit error handling.
- Never silently fail.
- Comments only when the “why” is non-obvious.
- No telemetry, analytics, or external calls by default.
- No hardcoded secrets.

## Privacy & Permissions
- Respect the module permission system. Do not bypass it.
- Admin controls which users can access which modules.
- Support both locked modules (visible but password-protected) and hidden modules (not shown until unlocked).
- All sensitive actions should be auditable.

## Testing
- Unit tests for core business logic (nutrition calculations, shopping list generation, permission checks, etc.).
- Prefer tests that can run inside Docker.
- New features should include basic tests when practical.

## Git & PRs
- Clear commit messages: “feat: add pantry low-stock indicator”, “fix: correct meal plan shopping list generation”.
- PRs against main with a short summary of what changed and why.
- Link related issues.

## Never Do
- Do not add telemetry or third-party analytics without explicit approval.
- Do not hardcode secrets or API keys.
- Do not require a cloud account or external service for core functionality.
- Do not create data silos between modules.
- Do not bypass the permission or privacy systems.

## Running Locally
Prefer `docker-compose up` as the primary way to start the full stack.
