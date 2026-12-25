# Privacy and Sensitivity

## 1. Purpose

Vita must reflect the real-world privacy expectations of each module.
Not every module is a private health application, and not every piece of
personal information is sensitive.

Privacy, ownership, and intended sharing are separate concepts.

## 2. Three distinct dimensions

### Ownership

Identifies whether information belongs to an individual, household, or
collaborative scope.

### Intended sharing

Describes the expected sharing context, such as private to an
individual, shared within a household, or shared with selected
participants.

### Sensitivity

Describes whether information requires additional protection because of
its content or context.

None of these dimensions should be inferred automatically from another.

Examples:

-   A personal recipe may be private but not sensitive.
-   A household shopping list is shared and ordinarily not sensitive.
-   A food log may be personal and deserve privacy controls because it
    can reveal habits or personal circumstances.
-   A private medical consultation note may be personal and sensitive.

## 3. Sensitivity classifications

Core should support a small, extensible classification mechanism. An
initial conceptual set is:

-   **Standard:** Subject to ordinary module and resource permissions.
-   **Sensitive:** Requires additional explicit authorization.
-   **Restricted:** Requires stronger protection and may be subject to
    additional consent or legal restrictions.

The exact enforcement behavior and whether modules need all
classifications should be defined in the shared policy contract.

## 4. Module-defined sensitivity

Modules identify which record types, fields, attachments, or events may
contain sensitive information.

Examples:

-   Care: consultation notes, selected medical documents, or other
    private clinical details.
-   Food Log: eating patterns, notes, or other potentially revealing
    personal details.
-   Pantry: ordinarily standard household inventory.
-   Shopping Lists: ordinarily standard collaborative information.
-   Recipes: ordinarily standard, though a user may choose private
    ownership or sharing.

These examples are not universal classifications. Modules must assess
their own data and use appropriate defaults.

## 5. Field-level protection

A record can contain both standard and sensitive information.

For example, an appointment may expose its date, time, provider, and
location to an authorized viewer while withholding private notes.

The system must enforce field-level restrictions on the server.
Unauthorized values must not leak through API payloads, search snippets,
notifications, exports, logs, widgets, or document previews.

The user interface should communicate when information is withheld
without revealing the withheld content.

## 6. User control and defaults

Modules should provide sensible defaults based on their purpose and
real-world use. Users may be able to change sharing or sensitivity
settings where the module supports it.

The architecture should avoid requiring users to configure every field
manually. Module designers should identify likely sensitive data during
design and mark it appropriately by default.

## 7. Privacy scenarios in module design

Every module design should consider:

-   Whether another person might legitimately manage the user's data.
-   Whether a household member may have access to the module.
-   Which information should remain private even when the record itself
    is shared.
-   Whether sensitive fields could be overlooked in a new feature.
-   Whether a notification or preview could disclose sensitive
    information.
-   Whether exports, search, and background processes respect the same
    restrictions.

## 8. Server administrator limitation

Application-level privacy controls protect information from other Vita
users according to the authorization model. They cannot guarantee
secrecy from a technically privileged server administrator who can
access underlying storage, databases, application files, or backups.

This limitation must be disclosed clearly to users. Stronger protection
against the server operator is a separate architectural choice with
tradeoffs for server-side functionality.
