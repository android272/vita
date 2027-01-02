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
 * Only ReferenceEntity rows with a FoodProfile are returned.
 * A past-the-end offset still returns the total and a null id.
 * ORDER BY matches `compareFoodSearchHits`: text score, then source
 * rank, then name, then id.
 */
export function foodSearchPageSql(input: FoodSearchStatement): Prisma.Sql {
  const matches = [
    Prisma.sql`e."canonicalName" ILIKE ${input.likePattern} ESCAPE '\\'`,
    Prisma.sql`coalesce(p."brand", '') ILIKE ${input.likePattern} ESCAPE '\\'`,
    Prisma.sql`coalesce(p."foodCategory", '') ILIKE ${input.likePattern} ESCAPE '\\'`,
    Prisma.sql`EXISTS (
      SELECT 1 FROM "EntityAlias" alias
      WHERE alias."entityId" = e."id"
        AND alias."alias" ILIKE ${input.likePattern} ESCAPE '\\'
    )`,
  ];
  if (input.tsQuery !== null) {
    matches.push(
      Prisma.sql`e."searchVector" @@ to_tsquery(${FOOD_SEARCH_TEXT_CONFIG}, ${input.tsQuery})`,
    );
    matches.push(
      Prisma.sql`EXISTS (
        SELECT 1 FROM "EntityAlias" alias
        WHERE alias."entityId" = e."id"
          AND to_tsvector(${FOOD_SEARCH_TEXT_CONFIG}, alias."alias")
            @@ to_tsquery(${FOOD_SEARCH_TEXT_CONFIG}, ${input.tsQuery})
      )`,
    );
  }
  if (input.useTrigram) {
    matches.push(Prisma.sql`${input.query} <% e."canonicalName"`);
    matches.push(
      Prisma.sql`EXISTS (
        SELECT 1 FROM "EntityAlias" alias
        WHERE alias."entityId" = e."id"
          AND ${input.query} <% alias."alias"
      )`,
    );
  }
  const sourceSql =
    input.source === null
      ? Prisma.sql`TRUE`
      : Prisma.sql`sr."sourceCode" = ${input.source}`;
  const fullTextScore =
    input.tsQuery === null
      ? Prisma.sql`0`
      : Prisma.sql`ts_rank(
          e."searchVector",
          to_tsquery(${FOOD_SEARCH_TEXT_CONFIG}, ${input.tsQuery})
        ) * ${FOOD_SEARCH_WEIGHT.fullText}::double precision`;

  return Prisma.sql`
    WITH matched AS (
      SELECT
        e."id",
        e."canonicalName" AS name,
        (
          CASE
            WHEN lower(e."canonicalName") = lower(${input.query})
              THEN ${FOOD_SEARCH_WEIGHT.exactName}::double precision
            ELSE 0
          END
          + CASE
            WHEN lower(e."canonicalName") LIKE ${input.prefixPattern} ESCAPE '\\'
              THEN ${FOOD_SEARCH_WEIGHT.namePrefix}::double precision
            ELSE 0
          END
          + ${fullTextScore}
          + word_similarity(${input.query}, e."canonicalName")
            * ${FOOD_SEARCH_WEIGHT.wordSimilarity}::double precision
        ) AS score,
        (CASE sr."sourceCode"
          WHEN 'USER' THEN ${FOOD_SOURCE_SEARCH_RANK.USER}::int
          WHEN 'VITA' THEN ${FOOD_SOURCE_SEARCH_RANK.VITA}::int
          WHEN 'USDA_FDC' THEN ${FOOD_SOURCE_SEARCH_RANK.USDA_FDC}::int
          WHEN 'CNF' THEN ${FOOD_SOURCE_SEARCH_RANK.CNF}::int
          WHEN 'OPEN_FOOD_FACTS' THEN ${FOOD_SOURCE_SEARCH_RANK.OPEN_FOOD_FACTS}::int
          ELSE ${FOOD_SEARCH_UNKNOWN_SOURCE_RANK}::int
        END) AS source_rank
      FROM "ReferenceEntity" e
      INNER JOIN "FoodProfile" p ON p."entityId" = e."id"
      INNER JOIN "SourceRecord" sr ON sr."canonicalEntityId" = e."id"
      WHERE e."deletedAt" IS NULL
        AND e."entityKind" = 'food'
        AND (
          (
            sr."sourceCode" = 'USER'
            AND e."householdId" = ${input.householdId}::uuid
          )
          OR (
            sr."sourceCode" IN (${Prisma.join(
              IMPORTED_FOOD_SOURCES.map((source) => Prisma.raw(`'${source}'`)),
            )})
            AND e."householdId" IS NULL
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
      ORDER BY score DESC, source_rank ASC, name ASC, "id" ASC
      LIMIT ${input.limit}::int
      OFFSET ${input.offset}::int
    ) page ON TRUE
  `;
}
