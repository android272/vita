import { Prisma } from '../../generated/prisma/client.js';

export const RECIPE_LIST_LIMIT = 100;

export interface RecipeSearchSqlInput {
  householdId: string;
  moduleId: string;
  query: string | null;
  tag: string | null;
  maxTotalMinutes: number | null;
}

/** Escape `\`, `%`, and `_` so a search is a literal substring. */
export function recipeLikePattern(query: string): string {
  return `%${query.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
}

/**
 * Ids of active recipes in one household and one recipe book.
 * Total time treats a missing prep or cook time as zero and adds extra times.
 */
export function recipeSearchSql(input: RecipeSearchSqlInput): Prisma.Sql {
  return Prisma.sql`
    SELECT r."id"
    FROM "Recipe" r
    WHERE r."householdId"::text = ${input.householdId}
      AND r."moduleId" = ${input.moduleId}
      AND r."deletedAt" IS NULL
      ${textClause(input.query)}
      ${tagClause(input.tag)}
      ${timeClause(input.maxTotalMinutes)}
    ORDER BY lower(r."title") ASC, r."id" ASC
    LIMIT ${RECIPE_LIST_LIMIT}
  `;
}

function textClause(query: string | null): Prisma.Sql {
  if (query === null) {
    return Prisma.empty;
  }
  const pattern = recipeLikePattern(query);
  return Prisma.sql`
    AND (
      r."title" ILIKE ${pattern} ESCAPE '\\'
      OR COALESCE(r."description", '') ILIKE ${pattern} ESCAPE '\\'
      OR EXISTS (
        SELECT 1
        FROM unnest(r."tags") AS tag
        WHERE tag ILIKE ${pattern} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM "RecipeIngredient" ingredient
        WHERE ingredient."recipeId" = r."id"
          AND ingredient."deletedAt" IS NULL
          AND ingredient."name" ILIKE ${pattern} ESCAPE '\\'
      )
      OR EXISTS (
        SELECT 1
        FROM "RecipeStep" step
        WHERE step."recipeId" = r."id"
          AND step."deletedAt" IS NULL
          AND step."text" ILIKE ${pattern} ESCAPE '\\'
      )
    )
  `;
}

function tagClause(tag: string | null): Prisma.Sql {
  if (tag === null) {
    return Prisma.empty;
  }
  return Prisma.sql`
    AND EXISTS (
      SELECT 1
      FROM unnest(r."tags") AS tag
      WHERE lower(tag) = lower(${tag})
    )
  `;
}

function timeClause(maxTotalMinutes: number | null): Prisma.Sql {
  if (maxTotalMinutes === null) {
    return Prisma.empty;
  }
  return Prisma.sql`
    AND COALESCE(r."prepMinutes", 0) + COALESCE(r."cookMinutes", 0)
      + COALESCE((
        SELECT SUM(extra."minutes")
        FROM "RecipeExtraTime" extra
        WHERE extra."recipeId" = r."id"
          AND extra."deletedAt" IS NULL
      ), 0)
      <= ${maxTotalMinutes}
  `;
}
