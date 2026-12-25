# Identity, Authentication, and Server Administration

## 1. Purpose

Vita must represent people independently of whether they can sign in. A
User identity is the stable subject to which records, ownership,
permissions, and history can be associated.

Authentication determines whether and how that User can access the
application. It must not define whether the person exists in Vita.

## 2. User identity

Every person represented in Vita has a User account.

A User account may exist with login disabled. This supports children,
dependents, or people whose Vita information is managed by another
authorized person. If the person later needs direct access, login can be
activated on the existing account without migrating their records to a
new identity.

**Foundational requirements:**

-   User identity is stable and independent of login credentials.
-   A User may exist without authentication credentials.
-   Login can be enabled, disabled, or activated later.
-   Enabling login must preserve the existing User identity, ownership
    references, and history.
-   Records must reference the relevant User identity, not an
    authentication credential or session.
-   Authentication identities, credentials, sessions, recovery
    mechanisms, and login state are separate concerns from domain
    records.

## 3. Authentication

Authentication is responsible for verifying a person signing in. Its
implementation may support passwords and other authentication mechanisms
as the product evolves.

Authentication responsibilities include:

-   Credential enrollment and management.
-   Sign-in and sign-out.
-   Session management.
-   Password reset and account recovery.
-   Login activation and deactivation.
-   Authentication security controls.

Changing credentials must not change record ownership or the User
identity.

## 4. Server administration

Server administrators are responsible for operating and configuring a
Vita installation and administering accounts.

Administrative capabilities may include:

-   Creating and configuring User accounts.
-   Enabling or disabling login.
-   Managing authentication settings and initiating credential recovery
    or password resets.
-   Assigning or revoking administrative roles.
-   Managing household configuration.
-   Granting or revoking module access and permission assignments.
-   Managing server-wide configuration and operational settings.

The exact administrator role hierarchy and permission granularity remain
implementation decisions.

## 5. Administration is not data access

Administrative authority and authorization to read personal or household
data are separate.

An administrator may be allowed to configure who can access a module
without automatically being allowed to access the module's underlying
records.

The application must not treat administrator status as an ordinary
blanket data-access grant.

However, Vita must be transparent about the limits of application-level
security: a server administrator with sufficient direct access to
databases, storage, application files, process memory, or backups may be
technically capable of accessing stored data outside normal Vita
authorization checks.

This limitation must be communicated to users. Stronger protection from
a technically privileged server operator would require additional
architecture, such as client-side or end-to-end encryption, with
significant tradeoffs for server-side processing, search, sharing, and
recovery.

## 6. Account administration and management

Server administration must remain distinct from delegated management of
another person's Vita information.

-   Server administration configures the platform and accounts.
-   Account/data management operates on another user's records within
    granted permissions.
-   Neither role should implicitly grant the other role's authority.

## 7. Account state and lifecycle

The design should support at least the conceptual distinction between:

-   User identity exists.
-   Login is not enabled.
-   Login is enabled.
-   Login is temporarily disabled or suspended.
-   Account is deactivated or pending deletion.

Exact states, transitions, and recovery procedures require
implementation design.

## 8. Audit expectations

Significant administrative actions should be audited, including account
creation, login activation/deactivation, credential recovery initiation,
administrator role changes, and permission assignment changes.

Audit events should record the actor and affected account without
recording secrets such as passwords, recovery tokens, or authentication
credentials.
