# Authentication

Password login is built into the API. SuperTokens is not required. Two-factor authentication is not part of Phase 1. Login runs through a list of `LoginFactor`s in `apps/api/src/auth/login-factor.ts`. Password is the only factor. A later TOTP factor implements the same interface and is added to that list. A session is created only after every required factor accepts the attempt.

A fresh database has no login. `POST /setup` creates the first admin. After that, an instance admin creates the other identities. This document covers setup, identity management, signing in, the session cookie, and the admin check.

Core v2 treats every person represented in Vita as a User identity, whether or not they can log in. Credentials and sessions are separate from that identity. A non-login identity can activate login later without losing records or changing the user id. Password hashes live on `AuthCredential`. `User.passwordHash` remains a nullable deprecated copy, and `User.active` remains the Phase 1 account flag alongside `accountState`. Server administrators do not receive personal-data access and cannot grant it.

## Passwords

Passwords are hashed with Argon2id (19 MiB of memory, 2 passes, 1 lane) by `PasswordHasher`. The hash is stored on `AuthCredential` (`type` `PASSWORD`). `User.passwordHash` remains a nullable deprecated copy so existing logins keep working. Login reads the credential first and falls back to that copy. The API never returns the hash and does not write the password or the hash to logs. A failed login says `Invalid credentials.` for a wrong password, an unknown identifier, an inactive account, and an identity that cannot sign in.

An identifier that contains `@` is the email. Anything else is the username. Both are trimmed and lowercased before lookup.

## Password policy for new accounts

Login checks the stored hash and does not apply this policy to passwords that are already saved. Setup, creating a user, and resetting a password do.

A password that the caller sends must be 12 to 1024 characters, must not contain control characters, and must not be a guessable password or the account's email, username, or display name. Guessable means a short blocklist (`password`, `admin`, `changeme`, `vita`, `secret`, and the other entries in `apps/api/src/auth/password-policy.ts`), that word plus up to six trailing digits, an all-digit password, or a password made of one repeated character. Spaces are removed only for that comparison, so a passphrase can contain spaces. The error does not repeat the password.

There is no default password. Omit `password` and the API generates a 24-character password with `crypto.randomInt`, returns it once in the response, and stores only the Argon2id hash. Sending `""` or `null` is `400`. A later `GET` does not return the password. The web client omits the field when the caller did not set one, so it does not invent one either.

## First-run setup

`GET /setup/status` is public. It returns `{ "complete": false }` until any user with instance role `ADMIN` exists, including an admin who was later marked inactive. It returns `{ "complete": true }` after that. It does not require a session.

`POST /setup` is public only until setup completes. The body is:

```json
{
  "displayName": "Ada",
  "householdName": "Home",
  "email": "ada@example.com",
  "username": "ada",
  "password": "correct horse battery staple",
  "locale": "en-US"
}
```

`email` and `username` are optional, and at least one is required. `password` is optional and follows the policy above. `role` is ignored. The new user is always instance `ADMIN`, and the household membership is always household `ADMIN`. Those are different columns.

`locale` is optional. It is a browser locale (`navigator.language`, such as `en-US` or `fr-FR`) or a region code (`US`, `LR`, `MM`). Setup stores `volumeUnitSystem`, `weightUnitSystem`, and `lengthUnitSystem` from that value: US, Liberia, and Myanmar are `IMPERIAL` for all three, and every other region is `METRIC`. A missing, blank, or unparseable locale is `METRIC`. `unitSystem` is optional too. When it is `IMPERIAL` or `METRIC`, that preset replaces the guess for every dimension. `volumeUnitSystem`, `weightUnitSystem`, `lengthUnitSystem`, or `unitDefaults` (`{ "volume", "weight", "length" }`) replace one dimension and win over the preset. Any other system value, including `null` and `imperial`, is `400` with `Unit system must be IMPERIAL or METRIC.` Naming the same dimension twice with two different systems is `400`. A non-string `locale` is `400`. After the admin account and household are entered, the web setup wizard pre-selects volume, weight, and length from `navigator.language`, notes that guess, and lets the admin keep those defaults or change each dimension (or apply an Imperial or Metric preset). It then sends the chosen `unitDefaults` with `POST /setup`. Reading and changing the stored defaults later is in [MODULES.md](MODULES.md).

The call creates the admin, creates the default household when the instance has none, and otherwise renames the earliest household to `householdName`. It links the admin to that household and upserts the instance unit-system settings. Those writes commit in one transaction. An advisory lock (`vita.setup`) serializes concurrent calls, and the second call sees the admin and returns `409` with `Setup is already complete.` A race cannot create two admins. Setup stays closed after that, including when the only admin is inactive. Deactivating the last active admin through the admin API is refused, so a normal install keeps one active admin.

- `201` with `user`, `household`, and `membership`. `password` is included only when the server generated it.
- `400` for a bad body or a password that fails the policy.
- `409` when an admin already exists, or when the email or username is already taken.
- The response never includes `passwordHash` or a password the caller sent.

The response does not sign the admin in. They use `POST /auth/login`.

## Managing users

These routes need a session whose instance role is `ADMIN`. `AuthGuard` and `AdminGuard` both run. A household admin who is an instance member is forbidden. No session is `401` with `Authentication is required.` An instance member is `403` with `Admin role is required.` Household `ADMIN` role scope is still open.

Creating or resetting a login is identity administration. It is not a grant of personal-data access. An instance admin cannot grant themselves or others access to personal records.

`GET /users` lists every account, including inactive ones, earliest first. The list is `UserAccount` objects. It has no password and no password hash.

`POST /users` creates an account and links it to the default household (the earliest one). Phase 1 has that one household, so the new person can sign in and land there. The body is:

```json
{
  "displayName": "Sam",
  "role": "MEMBER",
  "username": "sam",
  "householdRole": "ADMIN",
  "password": "correct horse battery staple"
}
```

`role` is `User.role`, the instance role, and it is required. `householdRole` is `HouseholdMember.role`. When it is omitted, the membership uses the same value as `role`. Sending a different `householdRole` stores the two roles independently. Changing `User.role` later does not change `HouseholdMember.role`. `password` follows the same generate-or-require rule as setup. The response is `user`, `membership`, and `password` only when generated.

`PATCH /users/:id` changes `displayName`, `role`, or both. It does not change the household role.

`POST /users/:id/deactivate` sets `active` to false and revokes every open session in the same transaction, so an existing cookie stops working. `POST /users/:id/reactivate` sets `active` back to true and does not clear `revokedAt`. The person signs in again. A deactivated user who tries to log in gets the same `401` `Invalid credentials.` as a wrong password.

`POST /users/:id/password` sets a new password. The body is `{ "password": "..." }` or `{}` to generate one. The hash is Argon2id. Open sessions are revoked in the same transaction. The old password stops working. The reset writes a Core audit event that names the acting admin and the affected user, and that user can see it in their access history. The audit row does not store the password. An admin reset is still a path into the account: Vita records and discloses it, and it does not grant personal-data access. A server operator with direct database access remains outside application audit visibility.

The last active instance admin cannot be demoted (`role` set to `MEMBER`) or deactivated. The check counts `User.role = ADMIN` and `active = true` inside a transaction locked with `vita.instance-admins`, so two parallel demotions cannot remove both of the last two admins. The response is `409`. Updating that admin's display name is allowed. Accounts are not deleted. Deactivation is how an admin turns a person off.

Creating a user before setup is not available to an anonymous caller (`401`). After setup, a missing default household is `409`. An unknown user id is `404`. A duplicate email or username is `409`.

## Sessions

`Session` is a PostgreSQL table. It stores the SHA-256 of a random token, the user, an optional active household, and when the session expires. Logout sets `revokedAt`. The row stays, so that cookie cannot be used again. The raw token is only in the cookie.

The cookie name is `vita_session`. The value is the token, a dot, and HMAC-SHA256 of the token using `SESSION_SECRET`. The cookie is `HttpOnly`, `SameSite=Lax`, and `Path=/`. `Secure` is set when `NODE_ENV` is `production`, unless `SESSION_COOKIE_SECURE` is `true` or `false`.

`SESSION_SECRET` is required and must be at least 32 characters. The API refuses to start without it. The value is not hardcoded. Changing it makes existing cookies fail, which signs those sessions out. Generate one with:

```bash
openssl rand -hex 32
```

`SESSION_TTL_SECONDS` is the session lifetime. The default is 14 days (1209600). The minimum is 60 seconds.

`GET /` and `GET /health` do not look up a session, so a cookie cannot turn a database outage into a failed health check.

## Endpoints

`POST /auth/login` body:

```json
{ "identifier": "ada@example.com", "password": "correct horse battery" }
```

- `200` with an auth profile and a `Set-Cookie` header when the password is accepted and the account is active.
- `401` with `Invalid credentials.` when the password is wrong, the identifier is unknown, or the account is inactive.
- `400` when the body is not an identifier and a password. The message does not include the password.
- `429` with `Too many login attempts. Try again later.` and a `Retry-After` header when the identifier is over the limit.

`POST /auth/logout` revokes the session named by the cookie and clears the cookie. It responds `204` even when the cookie is already missing or invalid.

`GET /auth/me` returns the same profile, or `401` with `Authentication is required.`

The profile looks like this:

```json
{
  "user": {
    "id": "…",
    "email": "ada@example.com",
    "username": "ada",
    "displayName": "Ada",
    "role": "ADMIN",
    "active": true
  },
  "activeHousehold": { "id": "…", "name": "Home" },
  "householdRole": "MEMBER",
  "memberships": [
    {
      "id": "…",
      "userId": "…",
      "householdId": "…",
      "role": "MEMBER"
    }
  ]
}
```

`user.role` is the instance role (`User.role`). `householdRole` is the role in `activeHousehold` (`HouseholdMember.role`). They are different columns. A person can be an instance admin and a household member, or the other way around, and can hold a different household role in each household.

## Active household

On login, the active household is the earliest household the user belongs to (`Household.createdAt`, then id). The session stores that id. Later requests keep it while the membership still exists. If it does not, the session moves to the earliest remaining membership, or to none.

Household-scoped queries use this id. Phase 1 has no household switcher. `activeHousehold` is null when the user has no membership.

## Household members

`GET /household/members` lists the active members of the signed-in user's active household. Any signed-in member of that household may call it. The response is `{ "members": [{ "id", "displayName", "role" }] }`, where `role` is the household role. Email, username, and inactive accounts are omitted. This is not `GET /users`, which stays instance administration.

## Instance admin

Enabling or disabling a module is instance administration. `AdminGuard` on `PATCH /modules/:id` requires a session whose instance role is `ADMIN`.

- No session: `401` `Authentication is required.`
- Instance `MEMBER`: `403` `Admin role is required.` A household admin who is an instance member is still forbidden. The same guard protects user management.
- Instance `ADMIN`: allowed, including when their household role is `MEMBER`.

`GET /modules` stays available without a session so the shell can list modules. This route does not evaluate manifest permissions. Module actions call `AuthorizationService` ([MODULES.md](MODULES.md) section 8). Phase 1 allows an active member of the active household to use a permission an enabled module declares, and denies a shopping item that member cannot see. Instance administration is not personal-data access.

## Rate limit

`LOGIN_MAX_ATTEMPTS` (default 5) failed logins per identifier are allowed in `LOGIN_WINDOW_SECONDS` (default 900). The window starts at the first failure. A successful login clears that identifier. The count is kept in the API process. One household install runs one API container. A correct password does not bypass a lock that is already in effect.

## Browser

The API allows credentialed CORS from `WEB_ORIGIN`, so the browser can store the cookie. The web client sends `credentials: 'include'`. `.env.example` leaves `SESSION_SECRET` blank so production Compose refuses that file. The development Compose file fills a public default when the variable is empty. A household server uses `.env.production.example` and sets its own secret.

## Web pages

The web app reads `GET /setup/status` before it shows a page.

- When that says setup is not complete, every route opens `/setup`. The wizard collects the admin display name, an email or username, the household name, and either a password or a request to generate one. `POST /setup` does not sign the admin in. A generated password stays on the page until they continue to `/login`. It is not stored in the browser beyond that screen.
- When setup is complete and there is no session, other routes open `/login`. `POST /auth/login` stores the cookie. A wrong password, an unknown identifier, and an inactive account all show the same failure.
- Signed-in routes redirect to `/login` after `POST /auth/logout`. The header shows the display name, the active household, and Log out.
- `/users` is instance administration. The nav shows it only when `user.role` is `ADMIN`. A household admin whose instance role is `MEMBER` does not see it, and opening the URL returns them home. Phase 1 has one household: the wizard names it, new people join it, and there is no household switcher.
- `/settings` is instance administration for module enablement. A member who opens it is sent to `/settings/units`.
- `/settings/units` is available to every signed-in member. The shell Settings destination opens `/settings` for an instance admin and `/settings/units` for a member. Admins change the instance defaults and the per-module overrides for volume, weight, and length. Members see the effective values. The example conversion follows the instance defaults.

`/users` lists every account, including inactive ones. Add, edit display name, change instance role, deactivate, reactivate, and reset password call the user routes. Omitting the password asks the server to generate one and the page shows that password once. The last active admin cannot be demoted or deactivated; the page shows that error.

`/settings` lists modules for an instance admin. The Modules tab calls `PATCH /modules/:id`. The shell updates the sidebar and the phone tab bar from that response. Settings → Units calls `GET /settings/unit-system`. An admin's changes call `PATCH /settings/unit-system` and `PATCH /settings/unit-system/modules/:id`.
