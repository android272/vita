import { describe, expect, it } from 'vitest';
import { parseNutritionDataSources } from './nutrition-data-sources-response.js';

const url = 'http://localhost:3001/nutrition/sources';

describe('parseNutritionDataSources', () => {
  it('reads imported status, food counts, and dataset versions', () => {
    expect(
      parseNutritionDataSources(
        {
          sources: [
            {
              source: 'USDA_FDC',
              imported: true,
              foodCount: 12,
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
        },
        url,
        200,
      ),
    ).toEqual({
      sources: [
        {
          source: 'USDA_FDC',
          imported: true,
          foodCount: 12,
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
  });

  it('rejects an unknown source', () => {
    expect(() =>
      parseNutritionDataSources(
        {
          sources: [
            {
              source: 'USER',
              imported: true,
              foodCount: 1,
              datasetVersion: null,
            },
          ],
        },
        url,
        200,
      ),
    ).toThrow(/unknown/);
  });
});
