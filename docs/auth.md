# Authentication

Password login is built into the API. SuperTokens is not required. Two-factor authentication is not part of Phase 1. Login runs through a list of `LoginFactor`s in `apps/api/src/auth/login-factor.ts`. Password is the only factor. A later TOTP factor implements the same interface and is added to that list. A session is created only after every required factor accepts the attempt.

There is no account-registration route here. First-run setup creates the first admin. This document covers signing in, the session cookie, and the admin check.

## Passwords

Passwords are hashed with Argon2id (19 MiB of memory, 2 passes, 1 lane) by `PasswordHasher`. The hash is stored on `User.passwordHash`. The API never returns it and does not write the password or the hash to logs. A failed login says `Invalid credentials.` for a wrong password, an unknown identifier, and an inactive account.

An identifier that contains `@` is the email. Anything else is the username. Both are trimmed and lowercased before lookup.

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

## Instance admin

Enabling or disabling a module is instance administration. `AdminGuard` on `PATCH /modules/:id` requires a session whose instance role is `ADMIN`.

- No session: `401` `Authentication is required.`
- Instance `MEMBER`: `403` `Admin role is required to enable or disable modules.` A household admin who is an instance member is still forbidden.
- Instance `ADMIN`: allowed, including when their household role is `MEMBER`.

`GET /modules` stays available without a session so the shell can list modules. Phase 1 still does not enforce module permission declarations.

## Rate limit

`LOGIN_MAX_ATTEMPTS` (default 5) failed logins per identifier are allowed in `LOGIN_WINDOW_SECONDS` (default 900). The window starts at the first failure. A successful login clears that identifier. The count is kept in the API process. One household install runs one API container. A correct password does not bypass a lock that is already in effect.

## Browser

The API allows credentialed CORS from `WEB_ORIGIN`, so the browser can store the cookie. The web client sends `credentials: 'include'`. `.env.example` leaves `SESSION_SECRET` blank so production Compose refuses that file. The development Compose file fills a public default when the variable is empty. A household server uses `.env.production.example` and sets its own secret.
