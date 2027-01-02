import { Injectable } from '@nestjs/common';
import {
  NUTRITION_DATA_SOURCES,
  type NutritionDataSource,
  type NutritionDataSourcesResponse,
  type NutritionDataSourceStatus,
} from '@vita/types';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * Member-visible catalog status for licensed nutrition sources.
 * Reads Food counts and the latest successful NutritionImport version.
 * Does not return import errors, staging, or file paths.
 */
@Injectable()
export class NutritionDataSourcesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<NutritionDataSourcesResponse> {
    const [counts, versions] = await Promise.all([
      this.prisma.sourceRecord.groupBy({
        by: ['sourceCode'],
        where: {
          sourceCode: { in: [...NUTRITION_DATA_SOURCES] },
          canonicalEntity: {
            deletedAt: null,
            entityKind: 'food',
            foodProfile: { isNot: null },
          },
        },
        _count: { _all: true },
      }),
      Promise.all(
        NUTRITION_DATA_SOURCES.map((source) => this.latestVersion(source)),
      ),
    ]);
    const countBySource = new Map(
      counts.map((row) => [row.sourceCode, row._count._all]),
    );
    const versionBySource = new Map(versions);
    return {
      sources: NUTRITION_DATA_SOURCES.map((source) =>
        statusFor(
          source,
          countBySource.get(source) ?? 0,
          versionBySource.get(source) ?? null,
        ),
      ),
    };
  }

  private async latestVersion(
    source: NutritionDataSource,
  ): Promise<readonly [NutritionDataSource, string | null]> {
    const latest = await this.prisma.referenceImport.findFirst({
      where: { sourceCode: source, translationStatus: 'SUCCEEDED' },
      orderBy: [{ translatedAt: 'desc' }, { loadedAt: 'desc' }],
      select: { datasetVersion: true },
    });
    return [source, latest?.datasetVersion ?? null];
  }
}

function statusFor(
  source: NutritionDataSource,
  foodCount: number,
  datasetVersion: string | null,
): NutritionDataSourceStatus {
  return {
    source,
    imported: foodCount > 0,
    foodCount,
    datasetVersion,
  };
}
