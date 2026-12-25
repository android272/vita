# Module Integration and Design Requirements

## 1. Purpose

Every Vita module must integrate with Core identity, ownership,
authorization, privacy, audit, and notification infrastructure.

Modules should not independently reinvent these systems or bypass Core
enforcement.

## 2. Required module design declarations

Every module design specification must include a **Privacy, Ownership,
and Core Integration** section covering the following.

### 2.1 Purpose and sharing expectations

-   Is the module primarily personal, household-oriented, collaborative,
    or a combination?
-   What sharing behavior is normal for its real-world purpose?
-   Which information is expected to be shared?
-   Which information should remain private by default?

### 2.2 Ownership model

-   Which records can be personal?
-   Which records can be household-owned?
-   Which records can be collaborative?
-   Who is the subject of each record?
-   Who may create or modify records on another person's behalf?
-   How are creator, modifier, owner, subject, and participants
    represented?

### 2.3 Capabilities and access profiles

-   What meaningful capabilities does the module expose?
-   Which capabilities can be grouped into understandable user-facing
    access profiles?
-   What does view-only access mean?
-   What does collaboration mean?
-   What does full management mean?
-   Which operations require separate capabilities?

The module should not expose raw CRUD permissions as its primary
user-facing model.

### 2.4 Sensitivity

-   Which record types, fields, attachments, or notes may be sensitive?
-   Which fields should be marked sensitive by default?
-   Could a shared record contain private information?
-   Can a user view part of a record while other fields remain hidden?
-   Could search, notifications, exports, or previews leak sensitive
    information?

### 2.5 Real-world user scenarios

Consider at least:

-   A user managing their own data.
-   Another person managing some or all of the user's data.
-   A user granting read-only access.
-   A household member accessing shared resources.
-   A user revoking access.
-   A record being created by someone other than its subject or owner.
-   A user who needs ongoing or lifelong assistance.
-   A user who wants private information hidden even from someone who
    manages other parts of their account.

These are design scenarios, not a requirement to model every legal or
personal relationship as a Core entity.

### 2.6 Audit events

Declare meaningful events such as:

-   Record viewed.
-   Sensitive fields or attachments accessed, where measurable.
-   Record created or modified.
-   Record deleted.
-   Document downloaded or exported.
-   Permissions or sharing changed.
-   Important administrative actions within the module.

Do not put sensitive record contents into audit payloads.

### 2.7 Notification events

Declare which events are eligible for notification and which categories
users can configure.

Consider the difference between ordinary views, meaningful changes,
sensitive access, and destructive actions. Avoid treating every event as
notification-worthy.

### 2.8 Lifecycle

Define what happens when:

-   Access is revoked.
-   A record is deleted.
-   A user leaves a household.
-   A collaborative participant is removed.
-   A household is dissolved.
-   An account is deactivated or deleted.

## 3. Required implementation behavior

A module must:

-   Use stable Core User identities.
-   Represent ownership and subject explicitly.
-   Preserve creator and modifier attribution separately.
-   Use Core authorization for every protected read and write.
-   Enforce field and attachment sensitivity server-side.
-   Use Core audit/event infrastructure.
-   Use Core notification preferences and delivery.
-   Respect access revocation across APIs, search, files, widgets,
    exports, and background jobs.
-   Avoid leaking protected information in error messages, previews,
    logs, or generated summaries.

## 4. Module design review checklist

Before a module is considered architecturally ready, reviewers should be
able to answer:

1.  What data does it own, and at what ownership scopes?
2.  Who is each record about?
3.  Who can create records on behalf of someone else?
4.  What capabilities does the module expose?
5.  What are its ordinary access profiles?
6.  Which fields or resources are sensitive?
7.  What happens when access is revoked?
8.  What activity is audited?
9.  What activity can generate notifications?
10. What happens to data when users or households change?

## 5. Example privacy profiles (illustrative only)

-   **Pantry:** Household-oriented; ordinary inventory views generally
    do not warrant notifications. Inventory changes may be more
    important.
-   **Shopping Lists:** Collaborative; shared editing is expected.
    Deletions and changes may matter more than views.
-   **Recipes:** May be personal or household-owned; ordinarily not
    sensitive, but private collections may be supported.
-   **Meal Planning:** Often household or collaborative; individual
    dietary notes may need separate protection.
-   **Food Log:** Usually personal; eating patterns and notes can be
    revealing, so deliberate sharing and sensitivity review are
    appropriate.
-   **Care:** Usually personal to the patient/subject; appointment
    logistics may be shared while consultation notes and selected
    documents remain sensitive.

These examples guide design, not hard-coded Core policy.
