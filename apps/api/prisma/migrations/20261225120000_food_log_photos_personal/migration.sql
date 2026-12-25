-- Food Log photos are personal to the entry's user. Existing household-readable
-- assets become readable only by that user. Recipe and other household files stay.
UPDATE "FileAsset" AS asset
SET "userId" = entry."userId"
FROM "FoodLogEntry" AS entry
WHERE entry."photoAssetId" = asset.id
  AND asset."deletedAt" IS NULL
  AND (asset."userId" IS DISTINCT FROM entry."userId");
