-- Copy the existing unitSystem preset into the per-dimension instance defaults.
INSERT INTO "InstanceSetting" ("id", "key", "value", "createdAt", "updatedAt")
SELECT
  gen_random_uuid(),
  dimension.key,
  existing."value",
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "InstanceSetting" AS existing
CROSS JOIN (
  VALUES
    ('volumeUnitSystem'),
    ('weightUnitSystem'),
    ('lengthUnitSystem')
) AS dimension(key)
WHERE existing."key" = 'unitSystem'
  AND NOT EXISTS (
    SELECT 1
    FROM "InstanceSetting" AS present
    WHERE present."key" = dimension.key
  );

-- Null inherits the instance default for that dimension.
ALTER TABLE "InstanceModule"
  ADD COLUMN "volumeUnitSystem" "UnitSystem",
  ADD COLUMN "weightUnitSystem" "UnitSystem",
  ADD COLUMN "lengthUnitSystem" "UnitSystem";

-- A module that already overrode the single system keeps that override
-- for volume, weight, and length.
UPDATE "InstanceModule"
SET
  "volumeUnitSystem" = "unitSystem",
  "weightUnitSystem" = "unitSystem",
  "lengthUnitSystem" = "unitSystem"
WHERE "unitSystem" IS NOT NULL;
