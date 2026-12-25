# Module Integration and Design Requirements

## 1. Purpose

Every Vita module must integrate with Core identity, ownership,
authorization, privacy, audit, and notification infrastructure.

Modules should not independently reinvent these systems or bypass Core
enforcement.

The locked Core v2 decisions are indexed in
[core-foundation.md](core-foundation.md).

## 2. Required module design declarations

Every module design specification must include a **Privacy, Ownership,
and Core Integration** section covering the following.

### 2.1 Purpose and sharing expectations

- Is the module primarily personal, household-oriented, or a
  combination of those two ownership scopes?
- If people collaborate, how is that participation represented without
  creating a third ownership type?
- What sharing behavior is normal for its real-world purpose?
- Which information is expected to be shared?
- Which information should remain private by default?

### 2.2 Ownership model

- Which records are Personal?
- Which records are Household?
- Who is the subject of each record?
- Who may create or modify records on another person's behalf?
- How are creator (`createdById`), modifier (`updatedById`), owner,
  subject, privacy controller, and participants represented?
- For a private household record, who is the privacy controller, and
  who may change visibility?

`createdById` is attribution, not ownership.

### 2.3 Capabilities and access profiles

- What meaningful capabilities does the module expose?
- Which internal `<module>:read` / `<module>:write` primitives sit
  beneath those capabilities?
- Which capabilities can be grouped into understandable user-facing
  access profiles?
- What does view-only access mean?
- What does collaboration mean?
- What does full management mean?
- Which operations require separate capabilities?

The module should not expose raw CRUD permissions as its primary
user-facing model. The internal primitives remain.

### 2.4 Sensitivity

- Which record types, attachments, or notes may be Sensitive?
- What are the module's default and mandatory sensitivity levels
  (Standard or Sensitive)?
- Could a shared record need to be private?
- Could search, notifications, exports, files, widgets, or events leak
  a private or Sensitive record?
- Which fields might later need field-level protection, without
  treating that later capability as an initial requirement?

Users may raise sensitivity. They cannot lower mandatory module
protections.

### 2.5 Real-world user scenarios

Consider at least:

- A person managing their own data.
- Another person managing some or all of the user's data, within
  explicit, non-escalating, non-re-delegable grants.
- A person granting read-only access.
- A household member accessing shared resources.
- A person making one household record private.
- A person revoking access.
- A record being created by someone other than its subject or owner.
- A person who needs ongoing or lifelong assistance.
- A person who wants private information hidden even from someone who
  manages other parts of their records.
- A non-login User identity whose records must survive later login
  activation.

These are design scenarios, not a requirement to model every legal or
personal relationship as a Core entity.

### 2.6 Audit events

Declare meaningful events such as:

- Record created, modified, or deleted.
- Sensitive record accessed, where measurable.
- Document downloaded or exported.
- Permissions, sharing, or management changed.
- Important administrative actions within the module.

Ordinary household reads should be aggregated or excluded. Do not put
Sensitive record contents into audit payloads.

### 2.7 Notification events

Declare which events are eligible for notification and which categories
users can configure.

Consider the difference between ordinary views, meaningful changes,
Sensitive access, and destructive actions. Avoid treating every event as
notification-worthy. Discreet notifications never name a Hidden module.

### 2.8 Lifecycle

Define what happens when:

- Access is revoked.
- A record is deleted.
- A person leaves a household.
- A collaborative participant is removed.
- A household is dissolved.
- An identity is suspended, deactivated, or deleted.

Household data stays household-owned when a member leaves, with
attribution preserved. Detailed retention, recovery, and departure
policies are still open and must not be invented in a module design.

## 3. Required implementation behavior

A module must:

- Use stable Core User identities, including identities that cannot
  log in.
- Represent ownership and subject explicitly, using Personal or
  Household scope.
- Preserve creator and modifier attribution separately from ownership.
- Use Core authorization for every protected read and write.
- Enforce record-level privacy and sensitivity server-side.
- Use Core audit/event infrastructure.
- Use Core notification preferences and delivery.
- Respect access revocation across APIs, search, files, widgets,
  exports, notifications, events, and background jobs.
- Avoid leaking protected information in error messages, previews,
  logs, or generated summaries.
- Treat Locked and Hidden as device-level UI privacy on top of
  authorization, when those states exist.

## 4. Module design review checklist

Before a module is considered architecturally ready, reviewers should be
able to answer:

1.  What data does it own, and at which of the two ownership scopes?
2.  Who is each record about?
3.  Who can create records on behalf of someone else?
4.  What capabilities does the module expose, and which internal
    read/write primitives sit beneath them?
5.  What are its ordinary access profiles?
6.  Which records are Sensitive, and what mandatory protections apply?
7.  What happens when access is revoked?
8.  What activity is audited?
9.  What activity can generate notifications?
10. What happens to data when people or households change?

## 5. Example privacy profiles (illustrative only)

- **Pantry:** Household-oriented by default, with optional per-record
  privacy. Ordinary inventory views generally do not warrant
  notifications. Inventory changes may be more important.
- **Shopping Lists:** Household-owned. Shared editing is the normal
  experience. Deletions and changes may matter more than views.
  Phase 1 already enforces per-item visibility.
- **Recipes:** Household-oriented by default, with optional per-record
  privacy. Ordinarily Standard.
- **Meal Planning:** Household-owned. Collaboration is the normal
  experience. Individual dietary notes may later need separate
  protection.
- **Food Log:** Personal by default. Explicit sharing and management
  enable collaboration. Eating patterns and notes can be revealing.
  The migration choice for existing household-visible entries is still
  open.
- **Care:** Usually Personal to the patient or subject. Appointment
  logistics may be shared while consultation notes and selected
  documents remain Sensitive.

These examples guide design, not a license to invent open product
policy.
