-- Recipe photo. The column stores a public FileAsset id.
-- FileAsset stays in Core. There is no foreign key across owners.

ALTER TABLE "Recipe" ADD COLUMN "photoFileAssetId" UUID;
