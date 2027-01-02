import { describe, expect, it } from 'vitest';
import { NutritionDataSourcesService } from './nutrition-data-sources.service.js';

describe('NutritionDataSourcesService', () => {
  it('marks a source with no foods as not imported and omits admin fields', async () => {
    const prisma = {
      sourceRecord: {
        groupBy: async () => [{ sourceCode: 'USDA_FDC', _count: { _all: 4 } }],
      },
      referenceImport: {
        findFirst: async ({
          where,
        }: {
          where: { sourceCode: string };
        }): Promise<{ datasetVersion: string } | null> => {
          if (where.sourceCode === 'USDA_FDC') {
            return {
              datasetVersion: 'FoodData Central Foundation Foods October 2026',
            };
          }
          return null;
        },
      },
    };
    const service = new NutritionDataSourcesService(prisma as never);
    const listed = await service.list();
    expect(listed).toEqual({
      sources: [
        {
          source: 'USDA_FDC',
          imported: true,
          foodCount: 4,
          datasetVersion: 'FoodData Central Foundation Foods October 2026',
        },
        {
          source: 'CNF',
          imported: false,
          foodCount: 0,
          datasetVersion: null,
        },
        {
          source: 'OPEN_FOOD_FACTS',
          imported: false,
          foodCount: 0,
          datasetVersion: null,
        },
      ],
    });
    expect(JSON.stringify(listed)).not.toMatch(
      /errorMessage|errorDetails|staging|path|keepStaging/,
    );
  });
});
