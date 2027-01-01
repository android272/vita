import { Prisma } from '../generated/prisma/client.js';
import type { ParsedFoodSearch } from './food-search-query.js';
import {
  FOOD_SEARCH_TEXT_CONFIG,
  FOOD_SEARCH_UNKNOWN_SOURCE_RANK,
  FOOD_SEARCH_WEIGHT,
  FOOD_SOURCE_SEARCH_RANK,
} from './food-search-rank.js';
import { IMPORTED_FOOD_SOURCES } from './food-source.js';

export interface FoodSearchStatement extends ParsedFoodSearch {
  householdId: string;
}

/**
 * One page of visible foods, plus the unpaged total.
 * A past-the-end offset still returns the total and a null id.
 * ORDER BY matches `compareFoodSearchHits`: text score, then source
 * rank, then name, then id.
 */
export function foodSearchPageSql(input: FoodSearchStatement): Prisma.Sql {
  const matches = [Prisma.sql`"name" ILIKE ${input.likePattern} ESCAPE '\\'`];
  if (input.tsQuery !== null) {
    matches.push(
      Prisma.sql`"searchVector" @@ to_tsquery(${FOOD_SEARCH_TEXT_CONFIG}, ${input.tsQuery})`,
    );
  }
  if (input.useTrigram) {
    matches.push(Prisma.sql`${input.query} <% "name"`);
  }
  const sourceSql =
    input.source === null
      ? Prisma.sql`TRUE`
      : Prisma.sql`"source"::text = ${input.source}`;
  const fullTextScore =
    input.tsQuery === null
      ? Prisma.sql`0`
      : Prisma.sql`ts_rank(
          "searchVector",
          to_tsquery(${FOOD_SEARCH_TEXT_CONFIG}, ${input.tsQuery})
        ) * ${FOOD_SEARCH_WEIGHT.fullText}::double precision`;

  return Prisma.sql`
    WITH matched AS (
      SELECT
        "id",
        "name",
        (
          CASE
            WHEN lower("name") = lower(${input.query})
              THEN ${FOOD_SEARCH_WEIGHT.exactName}::double precision
            ELSE 0
          END
          + CASE
            WHEN lower("name") LIKE ${input.prefixPattern} ESCAPE '\\'
              THEN ${FOOD_SEARCH_WEIGHT.namePrefix}::double precision
            ELSE 0
          END
          + ${fullTextScore}
          + word_similarity(${input.query}, "name")
            * ${FOOD_SEARCH_WEIGHT.wordSimilarity}::double precision
        ) AS score,
        (CASE "source"
          WHEN 'USER' THEN ${FOOD_SOURCE_SEARCH_RANK.USER}::int
          WHEN 'VITA' THEN ${FOOD_SOURCE_SEARCH_RANK.VITA}::int
          WHEN 'USDA_FDC' THEN ${FOOD_SOURCE_SEARCH_RANK.USDA_FDC}::int
          WHEN 'CNF' THEN ${FOOD_SOURCE_SEARCH_RANK.CNF}::int
          WHEN 'OPEN_FOOD_FACTS' THEN ${FOOD_SOURCE_SEARCH_RANK.OPEN_FOOD_FACTS}::int
          ELSE ${FOOD_SEARCH_UNKNOWN_SOURCE_RANK}::int
        END) AS source_rank
      FROM "Food"
      WHERE "deletedAt" IS NULL
        AND (
          (
            "source" = 'USER'
            AND "householdId" = ${input.householdId}::uuid
          )
          OR (
            "source" IN (${Prisma.join(
              IMPORTED_FOOD_SOURCES.map((source) => Prisma.raw(`'${source}'`)),
            )})
            AND "householdId" IS NULL
          )
        )
        AND (${sourceSql})
        AND (${Prisma.join(matches, ' OR ')})
    )
    SELECT page."id" AS id, totals.total AS total
    FROM (SELECT COUNT(*)::int AS total FROM matched) totals
    LEFT JOIN LATERAL (
      SELECT "id"
      FROM matched
      ORDER BY score DESC, source_rank ASC, "name" ASC, "id" ASC
      LIMIT ${input.limit}::int
      OFFSET ${input.offset}::int
    ) page ON TRUE
  `;
}
