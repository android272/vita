import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  actorHouseholdId,
  requireActor,
  type ReferenceDataActor,
} from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { ReferenceEntityRepository } from './reference-entity.repository.js';
import { ReferenceEntityService } from './reference-entity.service.js';
import {
  parseReferenceSearchParams,
  REFERENCE_SEARCH_WORD_SIMILARITY_THRESHOLD_TEXT,
} from './reference-search.js';
import { referenceSearchPageSql } from './reference-search-sql.js';
import type {
  ReferenceSearchPage,
  ReferenceSearchParams,
} from './reference-data.types.js';
import { filterVisibleEntities } from './reference-visibility.js';

interface SearchHitRow {
  id: string | null;
  total: number | bigint;
}

@Injectable()
export class ReferenceSearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entities: ReferenceEntityRepository,
    private readonly views: ReferenceEntityService,
    private readonly authorizer: ReferenceDataAuthorizer,
  ) {}

  async search(
    actor: ReferenceDataActor,
    params: ReferenceSearchParams,
  ): Promise<ReferenceSearchPage> {
    const required = requireActor(actor);
    await this.authorizer.assertCanRead(required);
    const parsed = parseReferenceSearchParams(params);
    const rows = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT set_config(
          'pg_trgm.word_similarity_threshold',
          ${REFERENCE_SEARCH_WORD_SIMILARITY_THRESHOLD_TEXT},
          true
        )
      `;
      return tx.$queryRaw<SearchHitRow[]>(
        referenceSearchPageSql({
          ...parsed,
          householdId: actorHouseholdId(required),
        }),
      );
    });
    const total = Number(rows[0]?.total ?? 0);
    const ids = rows
      .map((row) => row.id)
      .filter((id): id is string => id !== null);
    const loaded = await this.entities.findManyByIds(ids);
    const visible = await filterVisibleEntities(
      this.authorizer,
      required,
      loaded,
    );
    const byId = new Map(visible.map((entity) => [entity.id, entity]));
    const entities = [];
    for (const id of ids) {
      const entity = byId.get(id);
      if (entity !== undefined) {
        entities.push(await this.views.toView(required, entity));
      }
    }
    return {
      query: parsed.query,
      domain: parsed.domain,
      entityKind: parsed.entityKind,
      source: parsed.source,
      limit: parsed.limit,
      offset: parsed.offset,
      total,
      entities,
    };
  }
}
