import { Prisma } from '../generated/prisma/client.js';
import type { ParsedReferenceSearch } from './reference-search.js';
import { REFERENCE_SEARCH_TEXT_CONFIG } from './reference-search.js';

export interface ReferenceSearchStatement extends ParsedReferenceSearch {
  householdId: string | null;
}

export function referenceSearchPageSql(
  input: ReferenceSearchStatement,
): Prisma.Sql {
  const matches: Prisma.Sql[] = [];
  if (input.query !== '') {
    matches.push(
      Prisma.sql`e."canonicalName" ILIKE ${input.likePattern} ESCAPE '\\'`,
    );
    matches.push(
      Prisma.sql`coalesce(e."scientificName", '') ILIKE ${input.likePattern} ESCAPE '\\'`,
    );
    matches.push(
      Prisma.sql`coalesce(e."description", '') ILIKE ${input.likePattern} ESCAPE '\\'`,
    );
    matches.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "EntityAlias" a
      WHERE a."entityId" = e."id"
        AND a."alias" ILIKE ${input.likePattern} ESCAPE '\\'
    )`);
    if (input.tsQuery !== null) {
      matches.push(
        Prisma.sql`e."searchVector" @@ to_tsquery(${REFERENCE_SEARCH_TEXT_CONFIG}, ${input.tsQuery})`,
      );
    }
    if (input.useTrigram) {
      matches.push(Prisma.sql`${input.query} <% e."canonicalName"`);
      matches.push(
        Prisma.sql`${input.query} <% coalesce(e."scientificName", '')`,
      );
      matches.push(Prisma.sql`EXISTS (
        SELECT 1 FROM "EntityAlias" a
        WHERE a."entityId" = e."id"
          AND ${input.query} <% a."alias"
      )`);
    }
  }

  const visibility =
    input.householdId === null
      ? Prisma.sql`e."householdId" IS NULL`
      : Prisma.sql`(e."householdId" IS NULL OR e."householdId" = ${input.householdId}::uuid)`;

  const domainSql =
    input.domain === null
      ? Prisma.sql`TRUE`
      : Prisma.sql`e."domain" = ${input.domain}`;
  const kindSql =
    input.entityKind === null
      ? Prisma.sql`TRUE`
      : Prisma.sql`e."entityKind" = ${input.entityKind}`;
  const sourceSql =
    input.source === null
      ? Prisma.sql`TRUE`
      : Prisma.sql`EXISTS (
          SELECT 1 FROM "SourceRecord" s
          WHERE s."canonicalEntityId" = e."id"
            AND s."sourceCode" = ${input.source}
        )`;
  const classificationSql =
    input.classificationScheme === null && input.classificationTerm === null
      ? Prisma.sql`TRUE`
      : Prisma.sql`EXISTS (
          SELECT 1
          FROM "EntityClassification" c
          JOIN "ClassificationTerm" t ON t."id" = c."termId"
          JOIN "ClassificationScheme" s ON s."id" = t."schemeId"
          WHERE c."entityId" = e."id"
            AND (${input.classificationScheme}::text IS NULL OR s."code" = ${input.classificationScheme})
            AND (${input.classificationTerm}::text IS NULL OR t."code" = ${input.classificationTerm})
        )`;
  const matchSql =
    matches.length === 0
      ? Prisma.sql`TRUE`
      : Prisma.sql`(${Prisma.join(matches, ' OR ')})`;

  return Prisma.sql`
    WITH matched AS (
      SELECT e."id", e."canonicalName"
      FROM "ReferenceEntity" e
      WHERE e."deletedAt" IS NULL
        AND ${visibility}
        AND ${domainSql}
        AND ${kindSql}
        AND ${sourceSql}
        AND ${classificationSql}
        AND ${matchSql}
    )
    SELECT page."id" AS id, totals.total AS total
    FROM (SELECT COUNT(*)::int AS total FROM matched) totals
    LEFT JOIN LATERAL (
      SELECT "id"
      FROM matched
      ORDER BY "canonicalName" ASC, "id" ASC
      LIMIT ${input.limit}::int
      OFFSET ${input.offset}::int
    ) page ON TRUE
  `;
}
