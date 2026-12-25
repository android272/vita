# Identity, Authentication, and Server Administration

## 1. Purpose

Vita must represent people independently of whether they can sign in. A
User identity is the stable subject to which records, ownership,
permissions, and history can be associated.

Authentication determines whether and how that person can access the
application. It must not define whether the person exists in Vita.

## 2. User identity

Every person represented in Vita has a User identity.

A User identity may exist with login disabled. This supports children,
dependents, or people whose Vita information is managed by another
authorized person. If the person later needs direct access, login can be
activated on the existing identity without migrating their records to a
new identity and without changing the user id.

**Foundational requirements:**

- User identity is stable and independent of login credentials.
- A User identity may exist without authentication credentials.
- Login can be enabled, disabled, or activated later.
- Enabling login must preserve the existing User identity, ownership
  references, and history.
- Records must reference the relevant User identity, not an
  authentication credential or session.
- Authentication identities, credentials, sessions, recovery
  mechanisms, and login state are separate concerns from domain
  records.

## 3. Authentication

Authentication is responsible for verifying a person signing in. Its
implementation may support passwords and other authentication mechanisms
as the product evolves.

Authentication responsibilities include:

- Credential enrollment and management.
- Sign-in and sign-out.
- Session management.
- Password reset and account recovery.
- Login activation and deactivation.
- Authentication security controls.

Changing credentials must not change record ownership or the User
identity.

## 4. Server administration

Server administrators are responsible for operating and configuring a
Vita installation and administering identities.

Administrative capabilities may include:

- Creating and configuring User identities, including non-login
  identities.
- Enabling or disabling login.
- Managing authentication settings and initiating credential recovery
  or password resets.
- Assigning or revoking administrative roles.
- Managing household configuration.
- Enabling or disabling modules for the installation.
- Managing server-wide configuration and operational settings.

Server administrators do not automatically receive access to personal
records. They cannot grant themselves or others access to personal data.
Login-capable adults solely control management access to their personal
data; administrators cannot grant it on their behalf.

The exact administrator role hierarchy remains an implementation
decision. Household `ADMIN` role scope is still open; see
[open-questions.md](open-questions.md).

## 5. Administration is not data access

Administrative authority and authorization to read personal or household
data are separate.

An administrator may configure installation settings and module
enablement without automatically being allowed to access a module's
underlying records.

The application must not treat administrator status as an ordinary
blanket data-access grant, and must not treat it as authority to assign
personal-data permissions.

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

## 6. Administration and management

Server administration must remain distinct from delegated management of
another person's Vita information.

- Server administration configures the platform and identities.
- Management operates on another person's records within explicitly
  granted permissions.
- Neither role should implicitly grant the other role's authority.
- Managers receive only explicitly granted authority. They cannot
  expand or delegate their permissions unless explicitly authorized,
  and delegated permissions cannot exceed the authority of the person
  granting them.
- Initial managers for non-login users are established explicitly
  during provisioning and are reviewed when the person activates
  login.
- Subject restrictions and applicable legal or guardianship
  arrangements must be accounted for. Which takes precedence when they
  conflict is still open.

## 7. Identity state and lifecycle

The design should support at least the conceptual distinction between:

- User identity exists.
- Login is not enabled.
- Login is enabled.
- Login is temporarily disabled or suspended.
- Identity is deactivated or pending deletion.

Exact states, transitions, recovery procedures, and retention windows
require the lifecycle policies listed in
[data-lifecycle-retention.md](data-lifecycle-retention.md). Those
policies are still open and must be defined before deletion or departure
features ship.

## 8. Audit expectations

Significant administrative actions are audited, including identity
creation, login activation or deactivation, credential recovery
initiation, administrator role changes, password resets, and management
or sharing changes.

An admin password reset (`POST /users/:id/password`) writes an
`ADMIN_ACTION` audit event with the acting admin as actor and the
affected user as `ownerUserId`, so that user can see the reset in their
own access history. The event does not store the password. The reset
capability remains: this is disclosure and accountability, not a removal
of admin recovery. A technically privileged server operator can still
act outside the application audit log.

Audit events should record the actor and affected identity without
recording secrets such as passwords, recovery tokens, or authentication
credentials.
