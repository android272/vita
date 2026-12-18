# Vita Design Document
**Self-Hosted Personal Kitchen & Health Platform**

**Version:** 0.2 (Draft)  
**Date:** 2026-12-11  
**Domain:** myvita.dev  
**Status:** Phase 1 decisions recorded — ready for implementation

---

## 1. Vision & Goals

Vita is a self-hosted personal kitchen and health platform. It aims to be the single, user-controlled place for food, nutrition, and optional wellness data.

**Primary goals:**
- Provide a high-quality, private alternative to commercial kitchen and health apps.
- Keep all data on the user’s own infrastructure (NAS, home server, VPS).
- Allow progressive expansion through modules and, eventually, plugins.
- Give the user strong, multi-layered control over privacy and visibility. That control starts in Phase 2. Phase 1 does not enforce privacy rules or module permissions.
- Deliver one experience for the household. Phase 1 is the web app plus an installable PWA. Native mobile and desktop (Flutter) are deferred and are not part of Phase 1.

**Core philosophy:**
One central database and API that owns all personal data. Modules and future plugins access shared data rather than creating silos. The user remains the sole owner and administrator of their information.

---

## 2. High-Level Architecture

### 2.1 Overall Structure
- **Monorepo** (Turborepo + pnpm recommended)
- **Shared Core API** (NestJS + TypeScript + Prisma)
- **Single PostgreSQL database** as the source of truth
- **Households.** The database is multi-household ready. Instance-wide tables (USDA nutrition data, instance settings, module enablement) have no `householdId`. Household-scoped tables (recipes, pantry, meal plans, shopping lists) carry a required `householdId`, and API queries scope them by the signed-in user's active household. Personal tables, including food log entries, carry `userId`. Phase 1 UI stays single-household: first-run setup creates one default household, and new members join it. A household switcher, invites, and cross-household sharing stay later work. `User.role` is the instance role. `HouseholdMember.role` is the role inside one household.
- **Web frontend** (Next.js App Router), including an installable PWA. This is the Phase 1 client.
- **Mobile + Desktop frontend** (Flutter — one codebase for Android, iOS, Windows, macOS, Linux) is deferred. Flutter is not part of Phase 1, and Phase 1 does not add an `/apps/mobile` app.
- **Background workers** (Redis + BullMQ)
- **Authentication:** password login built into Vita, with admin and member roles. Sessions are stored in PostgreSQL and sent as an httpOnly cookie. The instance role and the household role stay distinct. The session records the active household. SuperTokens is optional and is not required. Two-factor authentication is optional later.
- **Units:** all units are supported. The household has a default unit system, and a module or an individual recipe can override it.
- **Nutrition:** USDA FoodData Central is the first nutrition source. It is imported into PostgreSQL from the bulk download. The running app does not call USDA.
- **Phase 1 access:** no privacy rules and no permission enforcement. Every household member can edit and delete shared items. Phase 2 adds permission enforcement and privacy options for the food log.

### 2.2 Distribution
- Source code on GitHub
- API and web images published to GitHub Container Registry (GHCR)
- Users install primarily via `docker-compose.yml` that pulls pre-built images
- Landing page and documentation served from GitHub Pages at myvita.dev

### 2.3 Module Philosophy
Modules are the primary unit of functionality. Every major feature is a module that can be enabled or disabled. Modules communicate only through the shared database and a well-defined service layer. They do not call each other directly.

This design supports a progressive path toward a true plugin system without requiring one on day one.

### 2.4 How the Kitchen Modules Share Data
Kitchen modules feed each other through the shared database and service layer. They do not keep private copies of the same facts.

- Checking off a shopping item as bought adds it to the pantry by default. An instance setting controls this and defaults to on. A shopper can skip adding a specific item.
- Generating a shopping list from a meal plan can subtract what is already in the pantry.
- Cooking a recipe can consume pantry items and can create a food log entry.
- Voting (for example on meal plans) and ratings (for example on recipes) are optional later ideas. They are not part of Phase 1.

---

## 3. Core Modules (Kitchen)

These are the foundational modules. They should work well even if every other module is disabled.

### 3.1 Recipes / Cookbook
- Create, edit, and delete recipes
- Support for ingredients with quantities and units
- Nutrition calculation from USDA FoodData Central (imported locally) and custom foods
- Ratings are an optional later idea, not part of Phase 1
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
- Voting on the plan is an optional later idea, not part of Phase 1

### 3.4 Shopping Lists
- Auto-generated from meal plans (can subtract what is already in the pantry)
- Manual addition of items
- Check off items
- Bought items are added to the pantry by default, because the kitchen modules feed each other data. An instance setting controls this and defaults to on. A shopper can skip adding a specific item.
- Multiple lists (e.g., “Grocery Store”, “Costco”)

### 3.5 Food Log
- Record what was eaten
- Link to recipes or free-form entries
- Timestamped entries
- Optional photo
- Nutrition totals when possible
- Primary bridge between kitchen and health modules
- In Phase 1 every entry is visible to the whole household, and any member can edit or delete any entry
- Privacy options for who can see the food log are Phase 2. Phase 1 does not add privacy columns or visibility rules.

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
- Modules may declare permissions. Phase 1 stores those declarations and does not enforce them. Enforcement begins in Phase 2.

### 5.3 Future Plugin System (Phase 5+)
- External packages can be loaded at runtime or via configuration.
- Plugins declare their required permissions.
- Plugins use the same service layer as internal modules.
- Versioning and compatibility contracts for the shared API.
- Optional: plugin marketplace or Git-based discovery.

### 5.4 Shared Data Access Rule
Any module or plugin may read or write shared entities (food logs, measurements, symptoms, recipes, pantry items, and so on) through the shared service layer. There is no private data silo per module. Permission checks apply once Phase 2 enforcement exists. In Phase 1, every household member can read, edit, and delete shared kitchen data, and food log entries are visible to the household.

---

## 6. Permissions & Privacy System

This is a multi-layered system inspired by Android permissions and Google Photos Locked Folder. It is the target model, not the Phase 1 behavior.

Phase 1 has no privacy rules and no permission enforcement. Every household member can edit and delete shared items, and food log entries are visible to the whole household. Phase 2 adds permission enforcement, admin control of which users can access which modules, basic audit logging, and privacy options for the food log. Phase 3 adds locked and hidden modules. Do not implement permission screens, per-user module access, audit logging, locks, or hidden modules in Phase 1. Creating and managing admin and member accounts (section 6.2) is in scope for Phase 1.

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
Phase 1 has an instance admin who creates and manages member accounts (admin and member roles) during and after first-run setup. That account management is in scope for Phase 1. Enabling or disabling a module for the whole instance is also Phase 1. The controls below are enforced in Phase 2:

- Which modules are available on the instance, beyond the Phase 1 instance-wide enable/disable switch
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
These checks start in Phase 2. Phase 1 still routes data access through the service layer, and it does not deny reads or writes based on module permissions.

- All data access goes through the service layer.
- From Phase 2 on, the service layer checks current user permissions before allowing reads or writes.
- Denied permissions return clear errors.
- Audit log records sensitive actions.

---

## 7. Data Model Principles

- Single PostgreSQL database.
- Core entities are shared (User, FoodLog, Measurement, Symptom, Recipe, PantryItem, etc.).
- Modules may add their own tables, but they must reference shared entities where appropriate.
- Soft deletes preferred for user data.
- Timestamps on nearly all records.
- The database is multi-household ready. Instance-wide tables have no `householdId`. Household-scoped tables (recipes, pantry, meal plans, shopping lists) carry a required `householdId` and are read and written for the signed-in user's active household. Personal tables, including food log entries, carry `userId` and are visible to that household in Phase 1. Phase 1 UI stays on the default household created at first-run setup. Do not add food-log privacy columns in Phase 1.
- Extensible metadata fields (JSONB) where future flexibility is needed.

### 7.1 Nutrition ingestion

Nutrition imports use three layers, the way a system that collects data from many sources translates each source into its own schema.

- **Staging** holds each source’s data in that source’s own shape, plus a record of the source, the dataset version, and when it was loaded. For USDA FoodData Central, that means the bulk files as they arrived.
- **Translation** is plain code, with one translator per source. A translator reads staging and writes Vita’s own food tables. USDA is the first translator. A later source, or Vita’s own nutrition database, adds its own staging and its own translator.
- **Vita’s food tables** are what the app reads. Recipes, the pantry, and the food log never read source data directly. Those tables already record the source of each food (issue #21).

If a source changes its layout, only that source’s translator changes. The translation can be rerun from staging without downloading again.

Do not build a general-purpose mapping engine or a configuration language for translations.

USDA FoodData Central remains the first nutrition source, imported from the bulk download. The running app still does not call USDA or any other nutrition service.

Issue #52 tracks building the staging area and the USDA translation. Issue #22 is the USDA bulk importer. It currently describes mapping USDA files straight into the food tables. The importer loads staging, and the USDA translator writes Vita’s food tables.

---

## 8. User Experience Principles

- Kitchen features should feel complete and polished even if every health module is disabled.
- Health-related modules, once they exist, should be invisible by default for households that do not want them.
- Phase 1 has no privacy rules and no permission enforcement. Everyone in the household can edit and delete shared items, including other members’ food log entries. When Phase 2 and Phase 3 add permissions, food-log privacy options, and locks, those controls should be understandable to non-technical users.
- The Phase 1 client is the web app plus an installable PWA, so the household can use Vita on a phone without an app store. Flutter is deferred and is not part of Phase 1. Native mobile and desktop are not a Phase 1 deliverable.
- Offline-capable where practical. The Phase 1 PWA caches the app shell and shows a clear fallback when offline. An offline shopping list that syncs later is a stretch goal, not required for Phase 1.
- All units are supported (volume, mass, and common cooking counts). The instance has a default system, imperial or metric, guessed from region at first-run setup and changeable by an admin. A module or an individual recipe can override that default. Any member can still enter a quantity in any supported unit. Phase 1 has no separate per-user unit preference.
- Bought shopping items are added to the pantry by default, because the kitchen modules feed each other data.
- Voting and ratings are optional later ideas, not part of the Phase 1 experience.

---

## 9. Technical Stack (Recommended)

| Layer              | Technology                          | Notes |
|--------------------|-------------------------------------|-------|
| Monorepo           | Turborepo + pnpm                    | Proven for this style of app |
| Backend            | NestJS + TypeScript + Prisma        | Structure, type safety |
| Database           | PostgreSQL                          | Single source of truth. Household-scoped rows carry `householdId`. |
| Cache / Jobs       | Redis + BullMQ                      | Background tasks, including the nutrition import job |
| Auth               | Built-in password login             | Admin and member roles. Server-side sessions, httpOnly cookie. SuperTokens is optional and not required. 2FA is optional later. |
| Web                | Next.js (App Router) + Tailwind + PWA | Phase 1 client, including an installable PWA |
| Mobile / Desktop   | Flutter (deferred)                  | Not part of Phase 1. A single native codebase can come later. |
| Units              | Shared units package                | All units. Default system, plus module and recipe overrides. |
| Nutrition          | USDA FoodData Central               | First source. Bulk import into PostgreSQL. No runtime call to USDA. Custom foods allowed. |
| Container          | Docker + Docker Compose             | |
| Image Registry     | GitHub Container Registry (GHCR)    | |

---

## 10. Self-Hosting & Distribution

- Official installation method: Docker Compose. `docker-compose.prod.yml` pulls the published images. `docker-compose.yml` is the development stack.
- Images published to GHCR as `ghcr.io/<username>/vita-api` and `ghcr.io/<username>/vita-web` (`linux/amd64` and `linux/arm64`). `latest` and `edge` track the default branch. Semver tags track releases. `sha-<commit>` pins the commit.
- Bundled PostgreSQL and Redis, or an existing server selected with `DATABASE_URL` and `REDIS_URL`. Vita supports PostgreSQL only.
- Optional Traefik / Nginx Proxy Manager labels for reverse proxy
- Support for Tailscale / Headscale for secure remote access
- Configuration primarily via environment variables and a settings UI

---

## 11. Phased Delivery

### Phase 1 — Core Kitchen
- Recipes, Pantry, Meal Planning, Shopping Lists, Food Log
- Web app and installable PWA. Flutter is deferred and is not part of Phase 1.
- Built-in password auth, with admin and member roles. SuperTokens is not required. 2FA is optional later, not in this phase.
- Multi-household data model, with Phase 1 UI on one default household. Every member of that household can edit and delete its shared items. Food log entries carry `userId` and are visible to the household.
- Unit system: all units supported, with a default system (imperial or metric) and module or recipe overrides
- USDA FoodData Central as the first nutrition source, imported into the local database
- Bought shopping items added to the pantry by default
- Docker Compose deployment
- Simple module enable/disable (declarations of future permissions are stored, not enforced)
- No privacy rules and no permission enforcement

### Phase 2 — Permissions Foundation
- Enforce module permission declarations
- Admin control of module access per user
- Basic audit logging
- Privacy options for the food log (Phase 1 shows every entry to the household; Phase 2 adds choices for who can see entries)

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

## 12. Decisions & Open Questions

### 12.1 Decided

These questions from the 0.1 draft are closed:

- **Nutrition source.** USDA FoodData Central is the first nutrition source. It is public domain (CC0) and is imported from the bulk download into PostgreSQL (Foundation Foods and SR Legacy first; Branded Foods only behind an explicit flag). The running application does not call USDA or any other nutrition service. Custom, user-entered foods are allowed. Open Food Facts is not the first source.
- **Household model.** The database is multi-household ready. Instance-wide tables have no `householdId`. Household-scoped tables carry a required `householdId`, and API queries scope them by the signed-in user's active household. Personal tables, including food log entries, carry `userId`. Phase 1 UI stays single-household: first-run setup creates one default household, new members join it, and a household switcher, invites, and cross-household sharing stay later work. `User.role` (`ADMIN` or `MEMBER`) is the instance role for instance settings and modules. `HouseholdMember.role` is the role inside one household. In Phase 1, food log entries are visible to the household.

Related decisions recorded with them:

- **Nutrition ingestion.** Nutrition imports use three layers (section 7.1), the way a system that collects data from many sources translates each source into its own schema. Staging holds each source’s data in that source’s own shape, plus a record of the source, the dataset version, and when it was loaded. For USDA FoodData Central, that means the bulk files as they arrived. Translation is plain code, with one translator per source. It reads staging and writes Vita’s own food tables. USDA is the first translator. A later source, or Vita’s own nutrition database, adds its own staging and its own translator. Vita’s food tables are what the app reads. Recipes, the pantry, and the food log never read source data directly. Those tables already record the source of each food (issue #21). If a source changes its layout, only that source’s translator changes, and the translation can be rerun from staging without downloading again. Do not build a general-purpose mapping engine or a configuration language for translations. USDA FoodData Central remains the first nutrition source, imported from the bulk download. The running app still does not call USDA or any other nutrition service. Issue #52 tracks building the staging area and the USDA translation. Issue #22 is the USDA bulk importer. It currently describes mapping USDA files straight into the food tables. The importer loads staging, and the USDA translator writes Vita’s food tables.
- **Clients.** Phase 1 is web + PWA. Flutter is deferred and is not part of Phase 1.
- **Auth.** Password login is built into Vita. SuperTokens is optional and is not required. Two-factor authentication is optional later.
- **Units.** All units are supported, with a default system and overrides (module and recipe). The default is guessed from region at setup and can be changed by an admin.
- **Privacy.** Phase 1 has no privacy rules and no permission enforcement. Phase 2 adds them, including privacy options for the food log. Phase 3 adds locked and hidden modules.
- **Editing.** Everyone in the household can edit and delete shared items for now, including food log entries.
- **Shopping and pantry.** Bought shopping items are added to the pantry by default, because the kitchen modules feed each other data.
- **Later ideas, not scheduled.** Voting (for example on meal plans) and ratings (for example on recipes).

### 12.2 Still Open

- Recipe import quality and legal considerations
- Calendar integration (iCal feed vs. CalDAV)
- Data export formats (JSON, CSV, FHIR-inspired)
- Backup and restore strategy
- Conflict resolution if the stretch offline shopping list queues changes while offline (not required for Phase 1)

---

## 13. Success Criteria

- A user can run Vita on their own hardware with a single Docker Compose file.
- Kitchen features are useful and polished without any health modules enabled.
- A user can completely hide or password-protect sensitive modules (Phase 2 and Phase 3; not a Phase 1 requirement).
- Adding a new internal module does not require changes to unrelated modules.
- All user data remains in the user’s database.

---

**End of Design Document**
