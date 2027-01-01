# Vita Design Document
**Self-Hosted Personal Kitchen & Health Platform**

**Version:** 0.3 (Draft), Core v2 documentation reconciliation 2026-12-25  
**Date:** 2026-12-25  
**Domain:** myvita.dev  
**Status:** Product vision, kitchen and future-module overview, and roadmap. Platform mechanics live in the specs below.  
**Development stage:** Pre-release. Database and API changes do not need to preserve existing data; see the [Pre-release policy](AGENTS.md#pre-release-policy). Security, privacy, authorization, and audit requirements still apply.

This document owns what Vita is for and which phase a product behavior belongs to. When it and a platform spec disagree about a mechanism, the spec wins. When they disagree about product scope, this document wins. They were aligned on 2026-12-21 and reconciled with the locked Core v2 decisions on 2026-12-25.

### Specification index

| Spec | Owns |
| --- | --- |
| [docs/core-foundation.md](docs/core-foundation.md) | Core Foundation index, the ten locked Core v2 decisions, and the still-open product-policy questions |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Layers, services, declarative registration, build waves |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Tenancy, Prisma layout, shared-entity owners, `FileAsset`, `WorkspaceState` |
| [docs/MODULES.md](docs/MODULES.md) | Nine module contracts and the registry that ships today |
| [docs/UX.md](docs/UX.md) | Navigation, workspaces, drafts, disabled / locked / hidden behavior |
| [docs/UI.md](docs/UI.md) | Stone/sand tokens, light / dark / system theme, Lucide icons |
| [docs/COMPONENTS.md](docs/COMPONENTS.md) | Shared components in `@vita/ui` |
| [.cursor/skills/](.cursor/skills/) | Grok Build skills for those contracts |

---

## 1. Vision & Goals

Vita is a self-hosted personal kitchen and health platform. It aims to be the single, user-controlled place for food, nutrition, and optional wellness data.

**Primary goals:**
- Provide a high-quality, private alternative to commercial kitchen and health apps.
- Keep all data on the user’s own infrastructure (NAS, home server, VPS).
- Allow progressive expansion through modules and, eventually, plugins.
- Give the user strong, multi-layered control over privacy and visibility. Phase 1 wires Vita Core `AuthorizationService` and enforces per-item shopping list visibility (`HOUSEHOLD`, `PRIVATE`, or `SELECTED_USERS`) on top of an open household-member policy. Core v2 (the work formerly described as Phase 2) adopts Personal and Household ownership, sharing, access profiles, delegated management, mandatory audit, and Food Log as Personal by default. Phase 3 adds Locked and Hidden modules as device-level UI privacy on top of authorization. Those three availability and privacy states stay distinct (section 6).
- Deliver one experience for the household. Phase 1 is the web app plus an installable PWA. Native mobile and desktop (Flutter) are deferred and are not part of Phase 1.

**Core philosophy:**
One central database and API that owns all personal data. Modules and future plugins access shared data rather than creating silos. The user remains the sole owner and administrator of their information.

---

## 2. High-Level Architecture

### 2.1 Overall Structure
- **Monorepo** (Turborepo + pnpm recommended)
- **Shared Core API** (NestJS + TypeScript + Prisma)
- **Single PostgreSQL database** as the source of truth
- **Households.** The database is multi-household ready. Instance-wide tables (USDA nutrition data, instance settings, module enablement) have no `householdId`. Household-scoped tables (recipes, pantry, meal plans, shopping lists) carry a required `householdId`, and API queries scope them by the signed-in user's active household. Personal tables carry `userId`. Food log entries carry `userId` today and, in Phase 1, stay visible to the household. Core v2 makes Food Log Personal by default; the migration choice for existing entries is still open. Phase 1 UI stays single-household: first-run setup creates one default household, and new members join it. A household switcher, invites, and cross-household sharing stay later work. `User.role` is the instance role. `HouseholdMember.role` is the role inside one household. Household `ADMIN` role scope is still open.
- **Web frontend** (Next.js App Router), including an installable PWA. This is the Phase 1 client.
- **Mobile + Desktop frontend** (Flutter — one codebase for Android, iOS, Windows, macOS, Linux) is deferred. Flutter is not part of Phase 1, and Phase 1 does not add an `/apps/mobile` app.
- **Background workers** (Redis + BullMQ)
- **Authentication:** password login built into Vita, with admin and member roles. Sessions are stored in PostgreSQL and sent as an httpOnly cookie. The instance role and the household role stay distinct. The session records the active household. Built-in password login is the default. Optional OpenID Connect (OIDC) single sign-on and an optional SuperTokens adapter are later work (issue #61) and stay off unless a self-hoster enables them. A default install needs no external identity provider. Two-factor authentication is optional later.
- **Units:** all units are supported, including length. Volume, weight, and length each have a default system, and a module or an individual recipe can override each one.
- **Nutrition:** USDA FoodData Central is the first nutrition source. All nutrition sources use the shared import core. USDA is imported into PostgreSQL from the bulk download. The running app does not call USDA or any other nutrition service except for a bulk download an admin explicitly starts.
- **Phase 1 access:** `AuthorizationService` checks a declared permission on every module, command, widget, API route, search provider, and background job. The Phase 1 Kitchen policy allows every active member of the active household. Shopping list items carry per-item visibility — `HOUSEHOLD` (default), `PRIVATE` (creator only), or `SELECTED_USERS` — and that rule is enforced on every read, write, and check-off (section 3.4). Food log entries stay visible to the whole household in Phase 1. Core v2 replaces the open policy with ownership, sharing, access profiles, and delegated management. Food Log becomes Personal by default. Server admins do not receive personal-data access and cannot grant it. Call sites stay on the same service. Internal `<module>:read` / `<module>:write` primitives remain beneath user-facing profiles.

### 2.2 Distribution
- Source code on GitHub
- API and web images published to GitHub Container Registry (GHCR)
- Users install primarily via `docker-compose.yml` that pulls pre-built images
- Landing page and documentation served from GitHub Pages at myvita.dev

### 2.3 Module Philosophy
Modules are the primary unit of functionality. Every major feature is a module that can be enabled or disabled. Modules communicate only through the shared database and a well-defined service layer. They do not call each other directly.

This design supports a progressive path toward a true plugin system without requiring one on day one.

The household item catalog, household inventory, recipe and formula engine, and shopping list are shared platform services. Modules use them through the service layer. They do not keep a private copy of the same ingredients, stock, formulas, or shopping items. Recipe and formula rows carry a `moduleId`, so one engine can serve more than one module and each module’s queries stay on its own rows (sections 3.1, 3.2, and 3.4).

### 2.4 How the Kitchen Modules Share Data
Kitchen modules feed each other through the shared database and service layer. They do not keep private copies of the same facts.

- Checking off a shopping item as bought publishes the versioned event `shopping.item.purchased`. Pantry subscribes and adds the item to one pantry location by default. Shopping does not import Pantry or write pantry tables. A household setting (`shopping.restockPantry`, default on) turns restock off. A shopper can skip a specific item. A `PRIVATE` or `SELECTED_USERS` item does not restock the household pantry, and the event payload does not carry that item's name. The contract is in [docs/MODULES.md](docs/MODULES.md) and [docs/DATA_MODEL.md](docs/DATA_MODEL.md). Issue #36.
- Generating a shopping list from a meal plan can subtract what is already in the pantry.
- Cooking a recipe can consume pantry items and can create a food log entry. Consumption goes through one stock-deduction service that takes the recipe’s `moduleId`. Phase 1 calls it for kitchen recipes (`recipes`). When stock for an ingredient spans several locations, the service deducts in a deterministic order and reports which locations it drew from. Later formula modules reuse the same service.
- The shopping list is a shared platform service. Meal planning, the pantry, and manual entry use it in Phase 1. Later modules add items the same way and record `sourceModule`. A later module such as Supplements asks before adding a low-stock item. The item is added after the user confirms.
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
- `Recipe` carries a `moduleId`. Phase 1 kitchen recipes use `recipes`, which is the default. List, search, get, create, update, and delete for the kitchen are scoped by `householdId` and `moduleId = recipes`. A formula stored under another `moduleId` is not returned, edited, or deleted through those endpoints.
- Meal planning reads only `moduleId = recipes`, so a later non-food formula stays out of dinner search and off the meal plan.
- Ingredients link to the shared household `Food` catalog, including custom items that have no nutrition data. The same staples (honey, garlic, onions, herbs, vinegar, baking soda) can be used by later recipe books.
- The recipe service takes `moduleId` and defaults to `recipes`. Later modules call the same service. Photos and unit conversion are shared. Optional module-specific metadata attaches in extension tables in a later phase. Kitchen recipe tables do not gain module-specific columns.
- Marking a recipe cooked uses the shared, `moduleId`-aware stock-deduction service (section 3.2).
- Recipe import (future: URL scraping, OCR from photos)

### 3.2 Pantry Tracking
- Shared household inventory. Later modules (Apothecary, Broom Closet, Brewery, Supplements) use this inventory. They do not keep a separate stock table.
- Items point at the shared `Food` catalog or at free text. Quantity, unit, expiry date, and an optional low-stock threshold.
- The same item can hold stock in more than one location. Each location’s quantity is tracked on its own, and the household total rolls up across locations. The pantry can be grouped by location, with nested containers shown under their parent, or shown as that household rollup with a per-location breakdown.
- Custom storage locations and containers. The household names them (Kitchen Pantry, Fridge, Garage Chest Freezer, Spice Cabinet, and later Apothecary Cabinet, Broom Closet, Wine Cellar). Seeded defaults (pantry, fridge, freezer) can be renamed. A location may set an optional `parentId` so a container sits inside another location, such as a chest freezer inside the garage. A cycle, or a location that is its own parent, is rejected with a clear error. Deleting a location that still holds items or child locations does not silently delete that stock.
- Category and domain tags on the item or its catalog `Food`, such as `food` / `edible`, `apothecary`, `cleaning`, `brewing`, and `supplement`. `Food.category` itself stays free-form text. Phase 1 items default to edible / food. The kitchen pantry defaults to edible items. An explicit filter includes other categories.
- Consume items manually, or through the shared stock-deduction service when a recipe is cooked. That service takes the recipe’s `moduleId`. When stock spans locations, it deducts in a deterministic order and reports which locations were drawn from. Phase 1 calls it for `recipes`. Later formula modules reuse it against the same household stock.
- Low-stock indicators. Kitchen low stock can feed the shopping list. Later modules such as Supplements prompt before adding an item (section 3.4).

### 3.3 Meal Planning
- Calendar or weekly view
- Drag-and-drop recipes onto days
- Multiple meal slots per day (breakfast, lunch, dinner, snacks)
- Generate shopping list from meal plan, using only kitchen recipes (`moduleId = recipes`). Each generated item gets the household’s learned default store for that item, then for its category, when one exists, and is left unassigned otherwise (section 3.4).
- Copy previous weeks
- Voting on the plan is an optional later idea, not part of Phase 1

### 3.4 Shopping Lists
Shopping lists are a platform service. Any module adds items through the shopping service. Phase 1 callers are meal planning, the pantry, and manual entry. Later callers include Apothecary, Broom Closet / Cleaning, Brewery / Wine Cellar, Supplements, and Period Tracker.

- Multiple lists (for example “Grocery Store” and “Costco”).
- Quick add. A name is enough. Store, category, and visibility are optional and do not block the add.
- Each item records `source` (`MANUAL` or `MEAL_PLAN`) and `sourceModule` (the registry module id). Manual adds use `shopping`. Meal-plan generation uses `meal-planning` and `source = MEAL_PLAN`.
- Optional store and category (function or aisle) on each item. The household learns a default store, first per item (`Food` link or normalized name), then per category (for example meat). An item-level store wins over a category-level one. Meal-plan generation uses the learned store when the user did not pick one, and leaves the item unassigned when there is no learned default.
- Group the list by store or by category, or filter it to a single store. Items with no store sit in an unassigned group.
- Auto-generated from meal plans, and generation can subtract pantry stock. Generated items use `visibility = HOUSEHOLD`. Regeneration does not duplicate items for the same range, and it does not reveal or change items the requesting user cannot see.
- Check off items. Checking off records who and when, and publishes `shopping.item.purchased` (section 2.4). Pantry adds the item by default into the location the shopper selects, otherwise the item’s preferred or most recently used location, otherwise the default location. Stock already in other locations stays as it is. A household setting controls the pantry add and defaults to on. A shopper can skip a specific item.
- Per-item visibility, enforced in Phase 1 on every read, write, and check-off:
  - `HOUSEHOLD` is the default. Any household member can see and edit the item.
  - `PRIVATE` is creator-only (`createdBy`).
  - `SELECTED_USERS` is the creator plus chosen household members, stored in a join table (for example `ShoppingItemVisibleUser`). Only members of the same household can be selected.
- An item the caller cannot see is not found. It is not listed, updated, checked, or removed by clearing checked items. “Any member can edit any list” applies to the items that member is allowed to see.
- Low-stock adds from later modules are prompts. Supplements asks, and adds the item only after the user confirms. Period Tracker suggestions default to `PRIVATE`, with one tap to share with selected members or with the whole household (section 4).
- Kitchen manual adds and meal-plan generation stay `HOUSEHOLD` unless the user chooses another visibility.

### 3.5 Food Log
- Record what was eaten
- Link to recipes or free-form entries
- Timestamped entries
- Optional photo
- Nutrition totals when possible
- Primary bridge between kitchen and health modules
- Kitchen food search and the food log default to edible catalog items, using the same category and domain tags as the pantry (section 3.2)
- In Phase 1 every entry is visible to the whole household, and any member can edit or delete any entry
- Core v2 makes Food Log Personal by default, with explicit sharing and management. Phase 1 does not add food-log privacy columns or food-log visibility rules. Shopping list visibility (section 3.4) is separate and is part of Phase 1.
- Existing household-visible entries need a deliberate migration policy. Whether those entries keep their current access or transition to Personal is still open (section 12.2).

---

## 4. Optional / Future Modules

These modules are not required for the core experience. They can be enabled individually. None of them are Phase 1.

Several are planned on the shared platform services in sections 3.1, 3.2, and 3.4: one household item catalog and inventory, one recipe and formula engine isolated by `moduleId`, and one shopping list. They are Apothecary (issue #66), Broom Closet / Cleaning (issue #67), Brewery / Wine Cellar (issue #68), Supplements (issue #69), and Period Tracker (issue #70). Each stays disabled until the household turns it on. Kitchen recipe search and meal planning query `moduleId = recipes` only. Kitchen pantry, cookbook, and food log defaults show edible items.

### 4.1 Health Insights / Correlation
- Symptom journal
- Correlation views (e.g., magnesium intake vs. anxiety scores)
- Nutritional deficiency estimates based on food log
- Charts and trends

### 4.2 Supplements (issue #69)
- Log supplements: dosage, timing, and notes
- Link to symptoms or goals
- Herbal formulas, tinctures, salves, and syrups are the Apothecary recipe book (section 4.7), on the shared recipe engine
- Track supply counts in the shared household inventory (section 3.2), for example on a Supplement Shelf, tagged `supplement`
- When a supplement runs low or out, ask before adding it to the shopping list. Add it only after the user confirms, through the shopping service, with `sourceModule = supplements`. The user can mark that item `PRIVATE` or `SELECTED_USERS`

### 4.3 Body Measurements
- Weight, body fat, circumferences, blood pressure, etc.
- Graphs over time
- Optional photo progress

### 4.4 Workout Log
- Exercises, sets, reps, weight
- Workout templates
- Calendar view

### 4.5 Menstrual Cycle / Period Tracker (issue #70)
- Period logging
- Symptoms
- Predictions (optional)
- Optional supply counts for period products (tampons, pads, and similar) in the shared household inventory
- Supply and suggestion prompts (low on pads, or a pregnancy-test suggestion after enough days past the estimated cycle) ask the user before adding anything to the shopping list
- Items added from this module default to `PRIVATE`. One tap shares the item with selected household members (`SELECTED_USERS`) or with the whole household. The item records this module as `sourceModule`
- Cycle data follows the privacy model in section 6 when that model is built. Those controls land with Core v2 authorization and Phase 3 Locked and Hidden.

### 4.6 Pregnancy Tracking
- Due date, milestones, symptoms, measurements

### 4.7 Apothecary (issue #66)
A pantry and recipe book for holistic recipes (herbs, tinctures, salves, syrups), kept separate from dinner.

- Register `apothecary`, disabled by default.
- Recipes use the shared engine with `moduleId = apothecary`, including unit conversions, photos, steps, and scaling. They stay out of kitchen recipe search, meal planning, and the food log.
- Ingredients come from the shared catalog and inventory, so honey, garlic, onions, herbs, and spices deduct from the same household stock.
- Storage uses shared locations, for example an Apothecary Cabinet. Apothecary views show food and apothecary items.
- “Mark as made” uses the shared stock-deduction service.
- Optional metadata (botanical name, plant part, preparation, steep or infusion time, dosage notes) lives in extension tables keyed to the recipe or item.
- Shopping additions use `sourceModule = apothecary`.
- The module does not give medical advice, dosage recommendations, or safety claims.

### 4.8 Broom Closet / Cleaning (issue #67)
Homemade cleaners and the supplies used to make them.

- Register `cleaning`, disabled by default.
- Recipes use `moduleId = cleaning` and stay out of kitchen recipe search and meal planning. They reuse unit conversions, photos, and steps.
- Shared staples such as vinegar and baking soda deduct from the same household stock. Cleaning-only supplies (for example borax) are tagged `cleaning` and stay out of the kitchen cookbook and out of the pantry and food log defaults.
- Storage uses shared locations, for example a Broom Closet.
- “Mark as made” uses the shared stock-deduction service.
- Shopping additions use `sourceModule = cleaning`.

### 4.9 Brewery / Wine Cellar (issue #68)
Fermentation and brewing recipes, and a record of what is aging in a cellar.

- Register `brewery`, disabled by default.
- Recipes use `moduleId = brewery` and stay out of kitchen recipe search and meal planning. They reuse unit conversions, photos, and steps.
- Shared ingredients (honey, fruit, herbs) deduct from the same household stock.
- Cellar inventory uses shared locations, for example a Wine Cellar, and may track batches.
- Batch and aging notes (start date, expected ready date, vessel, notes) live in extension tables keyed to the recipe or inventory item.
- Starting a batch uses the shared stock-deduction service.
- Shopping additions use `sourceModule = brewery`.

### 4.10 Other Potential Modules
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
- Modules declare permissions and call Vita Core `AuthorizationService`. Phase 1 ships that service with an open household-member policy. Shopping item visibility is an additional Phase 1 rule inside the same check (section 3.4). Core v2 replaces the open policy with ownership, sharing, access profiles, and delegated management. Internal `<module>:read` / `<module>:write` primitives remain. Modules do not ship a second checker.

### 5.3 Future Plugin System (Phase 5+)
- External packages can be loaded at runtime or via configuration.
- Plugins declare their required permissions.
- Plugins use the same service layer as internal modules.
- Versioning and compatibility contracts for the shared API.
- Optional: plugin marketplace or Git-based discovery.

### 5.4 Shared Data Access Rule
Any module or plugin may read or write shared entities (food logs, measurements, symptoms, recipes, pantry items, shopping items, and so on) through the shared service layer. There is no private data silo per module. Those calls go through `AuthorizationService`. In Phase 1 the policy allows every household member to read, edit, and delete shared kitchen data they are allowed to see, and food log entries are visible to the household. Shopping list visibility is enforced in Phase 1 (section 3.4). Core v2 keeps Recipes, Pantry, Meal Planning, and Shopping Lists household-oriented, with optional per-record privacy, and makes Food Log Personal by default. A shared engine still scopes its queries: recipe and formula reads use `householdId` and `moduleId`, and kitchen catalog views default to edible items. Modules do not write another module's tables. The owners are in [docs/DATA_MODEL.md](docs/DATA_MODEL.md).

---

## 6. Permissions & Privacy System

This is a multi-layered system inspired by Android permissions and Google Photos Locked Folder. The service and the three states below are specified now. Core v2 authorization, mandatory audit, and the privacy locks land on the phase timeline in this section. The locked decisions are indexed in [docs/core-foundation.md](docs/core-foundation.md).

Phase 1 builds `AuthorizationService`. Every household member can edit and delete shared items they are allowed to see, and food log entries are visible to the whole household, because the Phase 1 policy is open for the household. Phase 1 also enforces per-item shopping list visibility: `HOUSEHOLD` (the default), `PRIVATE` (creator only), or `SELECTED_USERS` (creator plus members named in a join table). That rule applies on every shopping read, write, and check-off (section 3.4). Core v2 replaces that open policy with Personal and Household ownership, sharing, access profiles, and delegated management. It adds mandatory audit logging and makes Food Log Personal by default. Phase 3 adds Locked and Hidden modules as device-level UI privacy on top of authorization. Do not implement Core v2 sharing screens, audit logging, locks, hidden modules, or food-log privacy columns in Phase 1. Do call `AuthorizationService`, and do enforce shopping list item visibility, in Phase 1. Creating and managing admin and member identities (section 6.2) is in scope for Phase 1.

Disabled, Locked, and Hidden are different:

- **Disabled** is admin-controlled. The module is not available for the whole household. No navigation, drawer, switcher, search, command, widget, or data API for those people. Rows stay. Phase 1 ships the household-wide switch (`InstanceModule.enabled`). Later per-person availability, if any, stays distinct from Locked and Hidden. Household `ADMIN` role scope is still open.
- **Locked** is that user's device-level UI privacy (Phase 3), layered on authorization. Opening the module requires their PIN or password, including on a device that is already unlocked. Unlock does not grant access `AuthorizationService` would deny.
- **Hidden** is that user's device-level UI privacy (Phase 3), layered on authorization. The module is not shown in main nav, the app drawer, the switcher, or default lists. They reach it only through a tucked-away private area. It can also be Locked. Other members are unaffected. Discreet notifications never name a Hidden module.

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

The module declares those ids in its manifest. Phase 1's `AuthorizationService` allows them for household members under the open policy. Core v2 keeps those internal `<module>:read` / `<module>:write` primitives and adds user-facing access profiles and capabilities above them. The ids do not have to change for that layering.

### 6.2 Administration, ownership, and management
Phase 1 has an instance admin who creates and manages member identities (admin and member roles) during and after first-run setup. That identity administration is in scope for Phase 1. Enabling or disabling a module for the whole instance is also Phase 1.

Core v2 then applies these settled rules:

- There are two ownership scopes only: Personal and Household. Collaborative participation is attribution and interaction, not a third ownership type. `createdById` records who created the row.
- Recipes, Pantry, Meal Planning, and Shopping Lists are household-oriented by default, with optional per-record privacy. Household administration cannot override an individual's privacy restrictions.
- A private household record stays household-owned and has a privacy controller, initially the creator unless designated otherwise. Only that controller or an explicitly authorized delegate changes visibility.
- Food Log is Personal by default, with explicit sharing and management. The migration choice for existing entries stays open.
- Personal data owners control sharing. Login-capable adults solely control management of their personal data. Managers receive only explicit, non-escalating, non-re-delegable authority that cannot exceed the grantor.
- Server administrators get no automatic personal-data access and cannot grant themselves or others access to personal data.
- Audit is mandatory. Users may hide the access-history interface without disabling logging. Household audit visibility is still open.
- Sensitivity starts as Standard and Sensitive, record-level first. Users may raise sensitivity and cannot lower mandatory protections.

Still open, and not decided here: guardianship versus subject-restriction precedence, household audit visibility, household `ADMIN` role scope, lifecycle retention/recovery/departure policies, and the Food Log migration choice.

### 6.3 User-Level Privacy Locks

Phase 3. These are device-level UI privacy on top of authorization. They are not the admin Disabled switch in section 6.2.

**Locked modules**
- The signed-in user must enter their PIN or password to open the module, even when the device and the Vita session are already unlocked.
- Until they unlock it, their widgets, search, commands, and summaries omit that module's records.
- Unlock can last for a configurable time. It does not grant access the authorization service would deny, and it does not change the module for anyone else.

**Hidden modules**
- The module is not shown in main navigation, the app drawer, the app switcher, or default lists.
- The user reaches it only through a tucked-away private area.
- It can also be Locked, so the private area still asks for the PIN or password.
- Other household members who have not hidden it still see it normally.
- Discreet notifications never name a Hidden module.

### 6.4 Permission Enforcement

`AuthorizationService` is the check, starting in Phase 1. Shopping item visibility is part of that path (section 3.4). Core v2 changes the policy from "household members are allowed" to ownership, sharing, access profiles, and delegated management, and adds mandatory audit. The service layer is still the only door.

- All data access goes through the service layer.
- The service layer calls `AuthorizationService` before reads or writes.
- Denied permissions return clear errors.
- From Core v2, mandatory audit records creation, modification, deletion, permission and management changes, administrative actions, downloads and exports, and Sensitive-data access. Ordinary household reads are aggregated or excluded.

---

## 7. Data Model Principles

- Single PostgreSQL database. The Prisma 7 schema is `apps/api/prisma/schema/core.prisma` plus one `<module>.prisma` per module, applied by one Core migration runner. The ownership lint stops a module from editing another module's models. Details: [docs/DATA_MODEL.md](docs/DATA_MODEL.md).
- Core entities are shared (User, Food, FoodLog, Measurement, Symptom, Recipe, PantryItem, ShoppingItem, FileAsset, WorkspaceState, and so on).
- Modules may add their own tables, but they must reference shared entities where appropriate, and only through the owner's service. Uploads and photos use the Core `FileAsset` service (issue #25), not a per-module upload stack.
- Soft deletes preferred for user data.
- Timestamps on nearly all records.
- The database is multi-household ready. Instance-wide tables have no `householdId`. Household-scoped tables (recipes, pantry, meal plans, shopping lists) carry a required `householdId` and are read and written for the signed-in user's active household. There are two ownership scopes: Personal and Household. Personal tables carry `userId`. Food log entries carry `userId` and are visible to that household in Phase 1; Core v2 makes Food Log Personal by default, and the migration choice for existing entries stays open. `createdById` is attribution, not ownership. Phase 1 UI stays on the default household created at first-run setup. Do not add food-log privacy columns in Phase 1. Shopping items stay household-scoped and also carry per-item visibility (section 3.4).
- Extensible metadata fields (JSONB) where future flexibility is needed.

### 7.1 Nutrition ingestion

Nutrition imports use three layers, the way a system that collects data from many sources translates each source into its own schema.

- **Staging** holds each source’s data in that source’s own shape, plus a record of the source, the dataset version, and when it was loaded. For USDA FoodData Central, that means the bulk files as they arrived.
- **Translation** is plain code, with one translator per source. A translator reads staging and writes Vita’s own food tables. USDA is the first translator. A later source, or Vita’s own nutrition database, adds its own staging and its own translator.
- **Vita’s food tables** are what the app reads. Recipes, the pantry, and the food log never read source data directly. Those tables already record the source of each food (issue #21).

If a source changes its layout, only that source’s translator changes. The translation can be rerun from staging without downloading again.

Do not build a general-purpose mapping engine or a configuration language for translations.

All nutrition sources use the shared import core. USDA FoodData Central remains the first nutrition source, imported from the bulk download. The running app does not call USDA or any other nutrition service except for a bulk download an admin explicitly starts.

Imported foods from different sources stay separate rows. An admin can link equivalent imported foods into one combined food. Source records are never merged, overwritten, or averaged. The combined profile takes each nutrient from the highest-priority member that has it and records which source food supplied it. Unlinked foods continue to be read as before. Rebuilds run from the CLI, from admin Settings, and automatically after an import.

Credit nutrition data sources only on the Data sources and About page and on a standalone food’s details. A recipe’s source (`Recipe.sourceUrl`) is where that recipe came from. Do not show ingredient data sources inside recipes, recipe ingredient lists, recipe food search, or nutrition breakdowns embedded in recipes.

Issue #52 tracks building the staging area and the USDA translation. Issue #22 is the USDA bulk importer. It currently describes mapping USDA files straight into the food tables. The importer loads staging, and the USDA translator writes Vita’s food tables.

### 7.2 Shared catalog, inventory, recipes, and shopping

These shapes are the December 19, 2026 decisions (issues #21, #26, #30, #31, #34, #35, #36, and #40). Phase 1 implements them for the kitchen. Later modules reuse them. They do not add a second catalog, inventory, recipe table, or shopping list.

- **Household item catalog.** `Food` is the shared catalog for the household. A custom item (`source` `USER`) may omit nutrition data. `category` is free-form text, not a closed enum. Category and domain tags (edibility and domain, such as `food` / `edible`, `apothecary`, `cleaning`, `brewing`, and `supplement`) let Kitchen Cookbook and Food Log default to edible items, while the same staples (honey, garlic, onions, herbs, vinegar, baking soda) stay available to other modules. Domain tagging is part of the pantry work (issue #30). The catalog itself keeps `category` free-form (issue #21).
- **Storage locations.** `PantryLocation` is a household-defined container: a name, a sort order, and an optional `parentId`. Nesting is cycle-checked, and a location cannot be its own parent. The same catalog item can have stock in more than one location. Household totals roll up across locations. Deleting a location does not silently delete stock (issues #30 and #31).
- **Recipe and formula engine.** `Recipe` carries `moduleId`, default `recipes`, indexed with `householdId`. Kitchen endpoints and meal planning scope to `moduleId = recipes`. Later recipe books (`apothecary`, `cleaning`, `brewery`) call the same service with their own `moduleId`. Module-specific fields wait for extension tables (issue #26). Stock deduction takes `moduleId` and draws down the shared inventory, including across locations (issue #40).
- **Shopping list.** A shared service records `sourceModule`. Store and category are optional. The household remembers a default store per item, then per category. Visibility is `HOUSEHOLD`, `PRIVATE`, or `SELECTED_USERS`, with the selected members in a join table, enforced on every read, write, and check-off (issues #34, #35, and #37). Bought items publish `shopping.item.purchased`. Pantry restocks one location and leaves stock in other locations unchanged. Households can turn that restock off. The default is on (issue #36).
- **Files and workspace.** Photos and other uploads are Core `FileAsset` rows (issue #25). Open tabs, filters, selected records, and scroll are Core `WorkspaceState` per user. Non-sensitive unsaved drafts may use `sessionStorage` and never `localStorage`. See [docs/DATA_MODEL.md](docs/DATA_MODEL.md) and [docs/UX.md](docs/UX.md).

---

## 8. User Experience Principles

- Kitchen features should feel complete and polished even if every health module is disabled.
- Health-related modules, once they exist, should be invisible by default for households that do not want them.
- Phase 1 checks permissions through `AuthorizationService` and, under the open policy, everyone in the household can edit and delete shared items they are allowed to see, including other members’ food log entries. Shopping list items follow per-item visibility (`HOUSEHOLD`, `PRIVATE`, or `SELECTED_USERS`), and that control is part of the Phase 1 shopping list. Core v2 sharing, Food Log personal defaults, and Phase 3 locks should be understandable to non-technical users. Disabled, Locked, and Hidden stay three different ideas (section 6). Locked and Hidden are device-level UI privacy on top of authorization.
- The Phase 1 client is the web app plus an installable PWA, so the household can use Vita on a phone without an app store. Flutter is deferred and is not part of Phase 1. Native mobile and desktop are not a Phase 1 deliverable.
- Offline-capable where practical. The Phase 1 PWA caches the app shell and shows a clear fallback when offline. An offline shopping list that syncs later is a stretch goal, not required for Phase 1.
- All units are supported (volume, mass, length, and common cooking counts). Volume, weight, and length each have a default system, imperial or metric, guessed from region at first-run setup and changeable by an admin. A module or an individual recipe can override each dimension. Any member can still enter a quantity in any supported unit. Phase 1 has no separate per-user unit preference.
- Bought shopping items are added to the pantry by default, through `shopping.item.purchased`, because the kitchen modules feed each other data. A household can turn that off.
- Voting and ratings are optional later ideas, not part of the Phase 1 experience.

---

## 9. Technical Stack (Recommended)

| Layer              | Technology                          | Notes |
|--------------------|-------------------------------------|-------|
| Monorepo           | Turborepo + pnpm                    | Proven for this style of app |
| Backend            | NestJS + TypeScript + Prisma        | Structure, type safety |
| Database           | PostgreSQL                          | Single source of truth. Household-scoped rows carry `householdId`. |
| Cache / Jobs       | Redis + BullMQ                      | Background tasks, including the nutrition import job |
| Auth               | Built-in password login             | Admin and member roles. Server-side sessions, httpOnly cookie. Optional OIDC SSO and SuperTokens are later (issue #61) and are not required. 2FA is optional later. |
| Web                | Next.js (App Router) + Tailwind + PWA | Phase 1 client, including an installable PWA |
| Mobile / Desktop   | Flutter (deferred)                  | Not part of Phase 1. A single native codebase can come later. |
| Units              | Shared units package                | All units, including length. Per-dimension defaults for volume, weight, and length, plus module and recipe overrides. |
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
- Multi-household data model, with Phase 1 UI on one default household. Every member of that household can edit and delete shared items they are allowed to see. Food log entries carry `userId` and are visible to the household in Phase 1. Shopping items follow per-item visibility.
- Unit system: all units supported, including length, with a default system for volume, weight, and length (imperial or metric) and module or recipe overrides
- USDA FoodData Central as the first nutrition source, imported into the local database through the shared nutrition import core
- Bought shopping items restock the pantry by default via `shopping.item.purchased`, into one chosen, preferred, or default location. Households can turn restock off
- Docker Compose deployment
- Household-wide module enable/disable (the Disabled state). Declarations are checked by `AuthorizationService` under an open household-member policy
- Per-item shopping list visibility (`HOUSEHOLD` | `PRIVATE` | `SELECTED_USERS`), enforced on every read, write, and check-off. No grant/deny screens, no food-log privacy columns, and no Locked or Hidden modules
- Shared household catalog and inventory (sections 3.2 and 7.2): custom items without nutrition data, free-form `category`, category and domain tags, custom nested storage locations, multi-location stock, and household-wide rollups
- Shared recipe engine with `moduleId`. Phase 1 kitchen queries use `recipes` (section 3.1)
- Shopping list as a platform service: `sourceModule`, quick add, learned default stores, and grouping or filtering by store (section 3.4)

### Phase 2 — Core v2 identity, ownership, authorization, audit, and privacy
Core v2 evolves the platform already in this repository. It does not replace `AuthorizationService`, manifests, events, or `FileAsset`. Internal `<module>:read` / `<module>:write` primitives stay beneath user-facing access profiles. The locked decisions and still-open questions are in [docs/core-foundation.md](docs/core-foundation.md).

- Two ownership scopes: Personal and Household. Collaboration is participation and attribution. Shopping Lists and Meal Planning are household-owned.
- Recipes, Pantry, Meal Planning, and Shopping Lists stay household-oriented by default, with optional per-record privacy. A private household record keeps a privacy controller. Household administration cannot override an individual's privacy restrictions.
- Food Log is Personal by default, with explicit sharing and management. Phase 1 still shows every entry to the household. The migration choice for those existing entries is still open.
- Personal-data owners control sharing. Login-capable adults solely control management of their personal data. Managers receive only explicit, non-escalating, non-re-delegable authority. Server admins get no automatic personal-data access and cannot grant it.
- Mandatory Core audit logging. Users may hide the access-history UI without disabling logging. Ordinary household reads are aggregated or excluded. Household audit visibility is still open.
- Sensitivity is Standard and Sensitive, record-level first. Users may raise sensitivity and cannot lower mandatory protections.
- User identity is separate from credentials and sessions. Non-login users can activate login later without losing records.
- Call sites stay on `AuthorizationService`.

### Phase 3 — Privacy Locks
- Locked modules: that user's PIN or password, including on an already unlocked device. Device-level UI privacy on top of authorization.
- Hidden modules: tucked out of main nav, the app drawer, the switcher, and default lists, available from a private area, and combinable with Locked. Discreet notifications never name a Hidden module.

### Vita Core build waves

Product phases above say what the household gets. Waves in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) say what platform work lands first.

- Waves 0–4 are the Vita Core foundation (contracts, `AuthorizationService`, schema folder, registries, and a reference module).
- Kitchen UI issues #20, #28–#39, and #74 wait until those waves land.
- Nutrition and USDA backend issues #21, #22, #23, #24, and #52 may proceed once Wave 1 (the Core contracts package) lands. They follow the catalog ownership in section 7.2.

### Phase 4 — Health Modules
- Symptoms, Supplements, Measurements
- Basic correlation views
- Supplements uses the shared inventory and asks before adding a low-stock item to the shopping list (section 4.2)

### Phase 5 — Plugin System Exploration
- External module loading
- Plugin permission model
- Documentation for third-party modules

### Later work on the shared platform
Apothecary, Broom Closet / Cleaning, Brewery / Wine Cellar, Supplements, and Period Tracker (section 4, issues #66–#70) are planned on the shared catalog, inventory, recipe engine, and shopping list. They are not Phase 1. Optional OpenID Connect (OIDC) single sign-on and an optional SuperTokens adapter (issue #61) are also later. Built-in password login remains the default, and a default install includes neither.

---

## 12. Decisions & Open Questions

### 12.1 Decided

These questions from the 0.1 draft are closed:

- **Nutrition source.** USDA FoodData Central is the first nutrition source. It is public domain (CC0) and is imported from the bulk download into PostgreSQL (Foundation Foods and SR Legacy first; Branded Foods only behind an explicit flag). Health Canada's Canadian Nutrient File (CNF) 2026 is an additional bulk source, imported from an operator-provided ZIP or extracted directory under the Open Government Licence - Canada. All nutrition sources use the shared import core. The running application does not call USDA or any other nutrition service except for a bulk download an admin explicitly starts. Custom, user-entered foods are allowed. Open Food Facts is not the first source.
- **Household model.** The database is multi-household ready. Instance-wide tables have no `householdId`. Household-scoped tables carry a required `householdId`, and API queries scope them by the signed-in user's active household. Personal tables carry `userId`. Food log entries carry `userId` and, in Phase 1, are visible to the household. Core v2 makes Food Log Personal by default; the migration choice for existing entries is still open. Phase 1 UI stays single-household: first-run setup creates one default household, new members join it, and a household switcher, invites, and cross-household sharing stay later work. `User.role` (`ADMIN` or `MEMBER`) is the instance role for instance settings and modules. `HouseholdMember.role` is the role inside one household. Household `ADMIN` role scope is still open.

Related decisions recorded with them:

- **Nutrition ingestion.** Nutrition imports use three layers (section 7.1), the way a system that collects data from many sources translates each source into its own schema. Staging holds each source’s data in that source’s own shape, plus a record of the source, the dataset version, and when it was loaded. For USDA FoodData Central, that means the bulk files as they arrived. Translation is plain code, with one translator per source. It reads staging and writes Vita’s own food tables. USDA is the first translator. A later source, or Vita’s own nutrition database, adds its own staging and its own translator. Vita’s food tables are what the app reads. Recipes, the pantry, and the food log never read source data directly. Those tables already record the source of each food (issue #21). If a source changes its layout, only that source’s translator changes, and the translation can be rerun from staging without downloading again. Do not build a general-purpose mapping engine or a configuration language for translations. All nutrition sources use the shared import core. USDA FoodData Central remains the first nutrition source, imported from the bulk download. The running app does not call USDA or any other nutrition service except for a bulk download an admin explicitly starts. Issue #52 tracks building the staging area and the USDA translation. Issue #22 is the USDA bulk importer. It currently describes mapping USDA files straight into the food tables. The importer loads staging, and the USDA translator writes Vita’s food tables.
- **Clients.** Phase 1 is web + PWA. Flutter is deferred and is not part of Phase 1.
- **Auth.** Password login is built into Vita. SuperTokens is optional and is not required. Optional OpenID Connect (OIDC) single sign-on and an optional SuperTokens adapter are later work (issue #61) and stay off unless a self-hoster enables them. A default install needs no external identity provider. Two-factor authentication is optional later.
- **Units.** All units are supported, including length. Volume, weight, and length each have a default system and overrides (module and recipe or item). The defaults are guessed from region at setup and can be changed by an admin, together or one dimension at a time.
- **Privacy.** Phase 1 calls `AuthorizationService` with an open household-member policy and enforces per-item shopping list visibility. Each shopping item is `HOUSEHOLD` (the default), `PRIVATE` (the creator only), or `SELECTED_USERS` (the creator plus household members named in a join table). That rule is enforced on every read, write, and check-off (section 3.4, issues #34 and #37). Food log entries stay visible to the whole household in Phase 1. Phase 1 does not add Core v2 sharing screens, food-log privacy columns, Locked modules, or Hidden modules. Disabled (admin, household-wide in Phase 1) is separate from Locked and Hidden (section 6). Core v2 adopts the ten locked decisions in [docs/core-foundation.md](docs/core-foundation.md), including Personal and Household ownership, Food Log as Personal by default, mandatory audit, and Standard / Sensitive record-level sensitivity. Phase 3 adds Locked and Hidden modules as device-level UI privacy on top of authorization.
- **Core v2 ownership and identity.** Two ownership scopes only. `createdById` is attribution. User identity is separate from credentials and sessions. Non-login users can activate login later without losing records. Household data stays household-owned when a member leaves, with attribution preserved.
- **Editing.** Everyone in the household can edit and delete shared items for now, including food log entries. A shopping item is editable only by the members its visibility allows.
- **Shopping and pantry.** Bought shopping items publish `shopping.item.purchased`. Pantry adds them by default, because the kitchen modules feed each other data without importing each other. Restock lands in the location the shopper selects, otherwise the item’s preferred or most recently used location, otherwise the default location. Stock in other locations is left as it is. A household setting turns restock off and defaults to on. A shopper can skip one item (issue #36).
- **Household catalog and storage.** `Food` is the shared household item catalog. A custom item can omit nutrition data. `category` is free-form text. Category and domain tags (such as edible, apothecary, cleaning, brewing, and supplement) let Kitchen Cookbook and Food Log default to edible items, while staples such as honey, garlic, onions, herbs, vinegar, and baking soda stay available to every module (issues #21 and #30). Storage locations are user-defined. A location may set `parentId` to nest inside another location. Cycles are rejected. The same item can hold stock in more than one location, and household totals roll up across locations (issues #30 and #31).
- **Recipe and formula engine.** `Recipe` carries `moduleId`, defaulting to `recipes`. Queries scope by `householdId` and `moduleId`. Kitchen recipe search and meal planning see `recipes` only. Later recipe books (`apothecary`, `cleaning`, `brewery`) reuse the same engine, unit conversions, photos, and the `moduleId`-aware stock-deduction service. Optional module-specific metadata attaches in extension tables in a later phase, outside the kitchen recipe tables (issues #26 and #40).
- **Shopping list service.** The shopping list is a platform capability. Kitchen, meal planning, and the pantry use it in Phase 1. Later modules (Apothecary, Broom Closet / Cleaning, Brewery / Wine Cellar, Supplements, Period Tracker, and others) add items through the same service and record `sourceModule`. Adding an item needs only a name. Store and category are optional. The household learns a default store per item, then per category, and an item-level store wins. Lists can be grouped by store or category, or filtered to one store. A low-stock add from a module such as Supplements is a prompt, and the item is added after the user confirms (issues #34, #35, #37, and #69). Period Tracker suggestions default to `PRIVATE`, with one tap to share with selected members or the whole household (issue #70).
- **Future modules.** Apothecary (#66), Broom Closet / Cleaning (#67), Brewery / Wine Cellar (#68), Supplements (#69), and Period Tracker (#70) are planned on the shared catalog, inventory, recipe engine, and shopping list. They are not Phase 1 work.
- **Later ideas, not scheduled.** Voting (for example on meal plans) and ratings (for example on recipes).

### 12.2 Still Open

- Recipe import quality and legal considerations
- Calendar integration (iCal feed vs. CalDAV)
- Data export formats (JSON, CSV, FHIR-inspired)
- Backup and restore strategy
- Conflict resolution if the stretch offline shopping list queues changes while offline (not required for Phase 1)
- Guardianship versus subject-restriction precedence
- Household audit visibility for household-owned records
- Household `ADMIN` role scope
- Lifecycle policies: suspension and deactivation, deletion and recovery, household departure and dissolution, household retention, personal retention, audit retention, and backups and restoration
- Food Log migration choice for existing household-visible entries

---

## 13. Success Criteria

- A user can run Vita on their own hardware with a single Docker Compose file.
- Kitchen features are useful and polished without any health modules enabled.
- A user can hide a sensitive module and, separately, require their PIN or password to open it (Phase 3). Those locks are device-level UI privacy on top of authorization. An admin can disable a module for the household in Phase 1.
- Adding a new internal module does not require changes to unrelated modules.
- A later module can reuse the household catalog, inventory, recipe engine, and shopping list through the service layer, with its recipes isolated by `moduleId`.
- All user data remains in the user’s database.

---

**End of Design Document**
