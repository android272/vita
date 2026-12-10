# Vita Design Document
**Self-Hosted Personal Kitchen & Health Platform**

**Version:** 0.1 (Draft)  
**Date:** 2026-12-09  
**Domain:** myvita.dev  
**Status:** Design phase — ready for issue breakdown

---

## 1. Vision & Goals

Vita is a self-hosted personal kitchen and health platform. It aims to be the single, user-controlled place for food, nutrition, and optional wellness data.

**Primary goals:**
- Provide a high-quality, private alternative to commercial kitchen and health apps.
- Keep all data on the user’s own infrastructure (NAS, home server, VPS).
- Allow progressive expansion through modules and, eventually, plugins.
- Give the user strong, multi-layered control over privacy and visibility.
- Deliver a unified experience across web and mobile without forcing users to switch between separate apps.

**Core philosophy:**
One central database and API that owns all personal data. Modules and future plugins access shared data rather than creating silos. The user remains the sole owner and administrator of their information.

---

## 2. High-Level Architecture

### 2.1 Overall Structure
- **Monorepo** (Turborepo + pnpm recommended)
- **Shared Core API** (NestJS + TypeScript + Prisma)
- **Single PostgreSQL database** as the source of truth
- **Web frontend** (Next.js App Router)
- **Mobile + Desktop frontend** (Flutter — one codebase for Android, iOS, Windows, macOS, Linux)
- **Background workers** (Redis + BullMQ)
- **Authentication** (SuperTokens self-hosted or equivalent)

### 2.2 Distribution
- Source code on GitHub
- Docker images published to GitHub Container Registry (GHCR)
- Users install primarily via `docker-compose.yml` that pulls pre-built images
- Landing page and documentation served from GitHub Pages at myvita.dev

### 2.3 Module Philosophy
Modules are the primary unit of functionality. Every major feature is a module that can be enabled or disabled. Modules communicate only through the shared database and a well-defined service layer. They do not call each other directly.

This design supports a progressive path toward a true plugin system without requiring one on day one.

---

## 3. Core Modules (Kitchen)

These are the foundational modules. They should work well even if every other module is disabled.

### 3.1 Recipes / Cookbook
- Create, edit, and delete recipes
- Support for ingredients with quantities and units
- Nutrition calculation (when nutrition data is available)
- Photos
- Prep time, cook time, servings
- Search and filtering
- Recipe import (future: URL scraping, OCR from photos)

### 3.2 Pantry Tracking
- Inventory of ingredients and food items
- Quantity, unit, location, expiry date
- Multiple locations (pantry, fridge, freezer, etc.)
- Low-stock indicators
- Ability to consume items (manual or linked from food log / cooking)

### 3.3 Meal Planning
- Calendar or weekly view
- Drag-and-drop recipes onto days
- Multiple meal slots per day (breakfast, lunch, dinner, snacks)
- Generate shopping list from meal plan
- Copy previous weeks

### 3.4 Shopping Lists
- Auto-generated from meal plans
- Manual addition of items
- Check off items
- Optional integration with pantry (deduct on purchase)
- Multiple lists (e.g., “Grocery Store”, “Costco”)

### 3.5 Food Log
- Record what was eaten
- Link to recipes or free-form entries
- Timestamped entries
- Optional photo
- Nutrition totals when possible
- Primary bridge between kitchen and health modules

---

## 4. Optional / Future Modules

These modules are not required for the core experience. They can be enabled individually.

### 4.1 Health Insights / Correlation
- Symptom journal
- Correlation views (e.g., magnesium intake vs. anxiety scores)
- Nutritional deficiency estimates based on food log
- Charts and trends

### 4.2 Supplements & Remedies
- Log supplements, herbs, essential oils, tinctures
- Dosage, timing, notes
- Link to symptoms or goals

### 4.3 Body Measurements
- Weight, body fat, circumferences, blood pressure, etc.
- Graphs over time
- Optional photo progress

### 4.4 Workout Log
- Exercises, sets, reps, weight
- Workout templates
- Calendar view

### 4.5 Menstrual Cycle Tracking
- Period logging
- Symptoms
- Predictions (optional)

### 4.6 Pregnancy Tracking
- Due date, milestones, symptoms, measurements

### 4.7 Other Potential Modules
- Fasting timer
- Sleep log
- Mood tracking
- Practitioner notes
- Bloodwork / biomarker import

---

## 5. Progressive Plugin Architecture

### 5.1 Design Goals
- Allow new functionality to be added without modifying core code.
- Give modules (and future plugins) access to shared data.
- Keep the initial implementation simple while preserving a path to true plugins.

### 5.2 Current Approach (Phase 1–2)
- All modules live in the monorepo.
- Each module is a package or well-isolated folder.
- Modules register themselves with the core application.
- Modules access data only through a shared service / repository layer.
- Feature flags control which modules are loaded and visible.

### 5.3 Future Plugin System (Phase 3+)
- External packages can be loaded at runtime or via configuration.
- Plugins declare their required permissions.
- Plugins use the same service layer as internal modules.
- Versioning and compatibility contracts for the shared API.
- Optional: plugin marketplace or Git-based discovery.

### 5.4 Shared Data Access Rule
Any module or plugin may read or write shared entities (food logs, measurements, symptoms, etc.) provided it has been granted the appropriate permissions. There is no private data silo per module.

---

## 6. Permissions & Privacy System

This is a multi-layered system inspired by Android permissions and Google Photos Locked Folder.

### 6.1 Module Permission Declarations
Every module declares the capabilities it needs. Examples:
- `food_log:read`
- `food_log:write`
- `measurements:read`
- `symptoms:write`
- `pantry:write`
- `camera`
- `notifications`
- `data_export`

When a module is enabled, the user or admin sees a clear permissions screen and can grant or deny each permission.

### 6.2 Admin-Level Access Control
The instance administrator controls:
- Which modules are available on the instance
- Which users can access which modules
- Default permissions for new users
- Ability to view audit logs of access

### 6.3 User-Level Privacy Locks

**Locked Modules**
- Module is visible in navigation.
- Opening it requires a password or PIN set by the user.
- Session can remain unlocked for a configurable time.

**Hidden Modules**
- Module does not appear in normal navigation.
- Becomes visible only after a special unlock action (password, PIN, or gesture).
- Can re-hide automatically after timeout or on app close.
- Equivalent to Google Photos Locked Folder.

A module can be both hidden and password-protected once revealed.

### 6.4 Permission Enforcement
- All data access goes through the service layer.
- The service layer checks current user permissions before allowing reads or writes.
- Denied permissions return clear errors.
- Audit log records sensitive actions.

---

## 7. Data Model Principles

- Single PostgreSQL database.
- Core entities are shared (User, FoodLog, Measurement, Symptom, Recipe, PantryItem, etc.).
- Modules may add their own tables, but they must reference shared entities where appropriate.
- Soft deletes preferred for user data.
- Timestamps and user ownership on nearly all records.
- Extensible metadata fields (JSONB) where future flexibility is needed.

---

## 8. User Experience Principles

- Kitchen features should feel complete and polished even if every health module is disabled.
- Health-related modules should be invisible by default for users who do not want them.
- Permissions and privacy controls should be understandable to non-technical users.
- Mobile experience (Flutter) is a first-class citizen, not an afterthought.
- Offline-capable where practical (especially mobile food logging and pantry).

---

## 9. Technical Stack (Recommended)

| Layer              | Technology                          | Notes |
|--------------------|-------------------------------------|-------|
| Monorepo           | Turborepo + pnpm                    | Proven for this style of app |
| Backend            | NestJS + TypeScript + Prisma        | Structure, type safety |
| Database           | PostgreSQL                          | Single source of truth |
| Cache / Jobs       | Redis + BullMQ                      | Background tasks |
| Auth               | SuperTokens (self-hosted)           | Or equivalent |
| Web                | Next.js (App Router) + Tailwind     | |
| Mobile / Desktop   | Flutter                             | Single codebase |
| Container          | Docker + Docker Compose             | |
| Image Registry     | GitHub Container Registry (GHCR)    | |

---

## 10. Self-Hosting & Distribution

- Official installation method: Docker Compose
- Images published to `ghcr.io/<username>/vita`
- `docker-compose.yml` provided in the repository
- Optional Traefik / Nginx Proxy Manager labels for reverse proxy
- Support for Tailscale / Headscale for secure remote access
- Configuration primarily via environment variables and a settings UI

---

## 11. Phased Delivery

### Phase 1 — Core Kitchen
- Recipes, Pantry, Meal Planning, Shopping Lists, Food Log
- Basic auth and multi-user
- Docker Compose deployment
- Simple module enable/disable

### Phase 2 — Permissions Foundation
- Module permission declarations
- Admin control of module access per user
- Basic audit logging

### Phase 3 — Privacy Locks
- Password-locked modules
- Hidden modules

### Phase 4 — Health Modules
- Symptoms, Supplements, Measurements
- Basic correlation views

### Phase 5 — Plugin System Exploration
- External module loading
- Plugin permission model
- Documentation for third-party modules

---

## 12. Open Questions & Future Considerations

- Exact nutrition data source (USDA, Open Food Facts, user-entered, or hybrid)
- Recipe import quality and legal considerations
- Calendar integration (iCal feed vs. CalDAV)
- Multi-household or family sharing model beyond simple multi-user
- Data export formats (JSON, CSV, FHIR-inspired)
- Backup and restore strategy
- Mobile offline sync conflict resolution

---

## 13. Success Criteria

- A user can run Vita on their own hardware with a single Docker Compose file.
- Kitchen features are useful and polished without any health modules enabled.
- A user can completely hide or password-protect sensitive modules.
- Adding a new internal module does not require changes to unrelated modules.
- All user data remains in the user’s database.

---

**End of Design Document**
