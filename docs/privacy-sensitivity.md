# Privacy and Sensitivity

## 1. Purpose

Vita must reflect the real-world privacy expectations of each module.
Not every module is a private health application, and not every piece of
personal information is sensitive.

Privacy, ownership, and intended sharing are separate concepts.

## 2. Three distinct dimensions

### Ownership

Identifies whether information belongs to a person or a household. There
are two ownership scopes: Personal and Household. Collaboration is
participation, not a third ownership scope.

### Intended sharing

Describes the expected sharing context, such as private to an
individual, shared within a household, or shared with selected
participants.

A private record in a household-oriented module stays household-owned
and has a privacy controller. Only that controller, or an explicitly
authorized delegate, changes its visibility.

### Sensitivity

Describes whether information requires additional protection because of
its content or context.

None of these dimensions should be inferred automatically from another.

Examples:

- A personal recipe may be private but not sensitive.
- A household shopping list is shared and ordinarily not sensitive.
- A food log is Personal by default and may deserve privacy controls
  because it can reveal habits or personal circumstances.
- A private medical consultation note may be personal and Sensitive.

## 3. Sensitivity classifications

Initial sensitivity levels are **Standard** and **Sensitive**.

- **Standard:** Subject to ordinary module and resource permissions.
- **Sensitive:** Uses the same record authorization as Standard, and
  every successful read is written to the audit log.

Sensitivity is record-level first. Field-level sensitivity is a future
capability, not an initial requirement.

Modules define their default and mandatory sensitivity. Users may raise
sensitivity. They cannot lower mandatory module protections.

The classification mechanism should stay small. A later field-level
capability can extend enforcement without changing the two initial
levels.

## 4. Module-defined sensitivity

Modules identify which record types, attachments, or events may contain
Sensitive information.

Examples:

- Care: consultation notes, selected medical documents, or other
  private clinical details.
- Food Log: eating patterns, notes, or other potentially revealing
  personal details.
- Pantry: ordinarily Standard household inventory.
- Shopping Lists: ordinarily Standard household information.
- Recipes: ordinarily Standard, though a record may be made private.

These examples are not universal classifications. Modules must assess
their own data and use appropriate defaults.

## 5. Record-level protection first

The initial requirement is that a Sensitive or private record is
protected as a whole. Unauthorized callers must not receive the record
through API payloads, search, notifications, exports, widgets, files, or
cross-module events.

Field-level protection, such as showing an appointment's date and
provider while withholding private notes, is a later capability. Module
designs may note fields that will eventually need that treatment. They
must not treat field-level enforcement as already required.

Until field-level enforcement exists, a record that contains Sensitive
content should be classified Sensitive at record level when the module's
mandatory protections require it.

## 6. User control and defaults

Modules should provide sensible defaults based on their purpose and
real-world use. Users may change sharing or raise sensitivity where the
module supports it. Users cannot lower a mandatory module protection.

The architecture should avoid requiring users to configure every record
manually. Module designers should identify likely Sensitive data during
design and mark it appropriately by default.

Household administration cannot automatically override an individual's
privacy restrictions.

## 7. Privacy scenarios in module design

Every module design should consider:

- Whether another person might legitimately manage the user's data.
- Whether a household member may have access to the module.
- Which records should remain private even when the module is
  household-oriented.
- Whether Sensitive records could be overlooked in a new feature.
- Whether a notification or preview could disclose Sensitive
  information, or name a Hidden module.
- Whether exports, search, files, widgets, and background processes
  respect the same restrictions.

## 8. Server administrator limitation

Application-level privacy controls protect information from other Vita
users according to the authorization model. They cannot guarantee
secrecy from a technically privileged server administrator who can
access underlying storage, databases, application files, or backups.

Server administrators do not receive ordinary in-app access to personal
records, and they cannot grant themselves or others that access.

This limitation must be disclosed clearly to users. Stronger protection
against the server operator is a separate architectural choice with
tradeoffs for server-side functionality.
