# Food Log migration policy

Core v2 Step 5 makes **new** Food Log entries Personal, owned by the
person the entry is about (`userId`). Other household members see an
entry only through an explicit share or a delegated management grant.

Existing entries need a deliberate policy. This repository applies
**transition existing entries to Personal** until a different choice is
recorded. The applied policy is stored in `FoodLogAccessMigration`.

## Applied default

Migration `20261225140000_kitchen_ownership_privacy`:

1. Adds `FoodLogEntry.ownershipScope` with default `PERSONAL`.
2. Sets every existing row to `PERSONAL`. The owner is `userId`.
3. Inserts one `FoodLogAccessMigration` row with `policy = PERSONAL` and
   `cutoffAt` equal to the time the migration ran.

`createdById` stays attribution. It is not ownership.

## Switching existing entries to household-visible

If the recorded choice is to keep Phase 1 household-visible access for
entries that already existed, apply this adjustment. New entries stay
Personal.

```sql
UPDATE "FoodLogAccessMigration"
SET "policy" = 'HOUSEHOLD',
    "notes" = 'Existing Food Log entries keep Phase 1 household-visible access.';

UPDATE "FoodLogEntry"
SET "ownershipScope" = 'HOUSEHOLD'
WHERE "createdAt" < (SELECT "cutoffAt" FROM "FoodLogAccessMigration" LIMIT 1);
```

Authorization reads `FoodLogEntry.ownershipScope`. A `HOUSEHOLD` row
stays visible to active household members. A `PERSONAL` row is visible
to the owner, plus shares and management grants.

## Reversing the Personal transition

To undo the Personal transition after it has been applied:

```sql
UPDATE "FoodLogEntry"
SET "ownershipScope" = 'HOUSEHOLD'
WHERE "createdAt" < (SELECT "cutoffAt" FROM "FoodLogAccessMigration" LIMIT 1);

UPDATE "FoodLogAccessMigration"
SET "policy" = 'HOUSEHOLD',
    "notes" = 'Reverted existing Food Log entries to household-visible access.';
```

Do not drop `ownershipScope`. New entries continue to default to
`PERSONAL`.
