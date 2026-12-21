-- Food search needs pg_trgm for substring and typo matches, and a
-- tsvector column for full-text. Prisma Migrate emits the column and the
-- two GIN indexes. The extension, trigger, and backfill stay in this
-- migration because Prisma does not model them. The text config is
-- `simple`, matching FOOD_SEARCH_TEXT_CONFIG.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- AlterTable
ALTER TABLE "Food" ADD COLUMN     "searchVector" tsvector;

-- CreateIndex
CREATE INDEX "Food_name_trgm_idx" ON "Food" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Food_searchVector_idx" ON "Food" USING GIN ("searchVector");

CREATE OR REPLACE FUNCTION food_search_vector()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW."searchVector" := to_tsvector(
    'simple',
    coalesce(NEW."name", '') || ' ' ||
    coalesce(NEW."description", '') || ' ' ||
    coalesce(NEW."brand", '') || ' ' ||
    coalesce(NEW."category", '')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER food_search_vector
BEFORE INSERT OR UPDATE OF "name", "description", "brand", "category"
ON "Food"
FOR EACH ROW
EXECUTE FUNCTION food_search_vector();

UPDATE "Food" SET "name" = "name";
