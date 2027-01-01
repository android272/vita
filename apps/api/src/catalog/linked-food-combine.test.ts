import { describe, expect, it } from 'vitest';
import {
  combineLinkedFoodProfile,
  DEFAULT_LINKED_FOOD_SOURCE_PRIORITY,
  type CombineMember,
} from './linked-food-combine.js';

const USDA = '11111111-1111-4111-8111-111111111111';
const CNF = '22222222-2222-4222-8222-222222222222';
const SR = '33333333-3333-4333-8333-333333333333';

function member(
  overrides: Partial<CombineMember> & Pick<CombineMember, 'foodId' | 'source'>,
): CombineMember {
  return {
    sourceDataset: null,
    name: 'Potato',
    description: null,
    category: 'Vegetables',
    nutrients: [],
    portions: [],
    ...overrides,
  };
}

describe('combineLinkedFoodProfile', () => {
  it('keeps USDA calories and protein, including zero, and adds a CNF vitamin', () => {
    const combined = combineLinkedFoodProfile(
      [
        member({
          foodId: USDA,
          source: 'USDA_FDC',
          sourceDataset: 'foundation_food',
          nutrients: [
            { nutrientId: 'cal', amountPer100g: '0' },
            { nutrientId: 'pro', amountPer100g: '2.0' },
          ],
        }),
        member({
          foodId: CNF,
          source: 'CNF',
          nutrients: [
            { nutrientId: 'cal', amountPer100g: '77' },
            { nutrientId: 'pro', amountPer100g: '2.1' },
            { nutrientId: 'vit', amountPer100g: '19.7' },
          ],
        }),
      ],
      DEFAULT_LINKED_FOOD_SOURCE_PRIORITY,
      [],
    );
    expect(combined?.nutrients).toEqual([
      {
        nutrientId: 'cal',
        amountPer100g: '0',
        suppliedSource: 'USDA_FDC',
        suppliedFoodId: USDA,
      },
      {
        nutrientId: 'pro',
        amountPer100g: '2.0',
        suppliedSource: 'USDA_FDC',
        suppliedFoodId: USDA,
      },
      {
        nutrientId: 'vit',
        amountPer100g: '19.7',
        suppliedSource: 'CNF',
        suppliedFoodId: CNF,
      },
    ]);
  });

  it('lets Foundation Foods win over SR Legacy', () => {
    const combined = combineLinkedFoodProfile(
      [
        member({
          foodId: SR,
          source: 'USDA_FDC',
          sourceDataset: 'sr_legacy_food',
          name: 'SR potato',
          nutrients: [{ nutrientId: 'cal', amountPer100g: '80' }],
        }),
        member({
          foodId: USDA,
          source: 'USDA_FDC',
          sourceDataset: 'foundation_food',
          name: 'Foundation potato',
          nutrients: [{ nutrientId: 'cal', amountPer100g: '77' }],
        }),
      ],
      DEFAULT_LINKED_FOOD_SOURCE_PRIORITY,
      [],
    );
    expect(combined?.name).toBe('Foundation potato');
    expect(combined?.nutrients[0]?.amountPer100g).toBe('77');
  });

  it('keeps higher-priority portions and adds distinct lower-priority portions', () => {
    const combined = combineLinkedFoodProfile(
      [
        member({
          foodId: USDA,
          source: 'USDA_FDC',
          sourceDataset: 'foundation_food',
          portions: [
            {
              description: '1 cup',
              gramWeight: '150',
              volumeAmount: '1',
              volumeUnit: 'cup',
            },
          ],
        }),
        member({
          foodId: CNF,
          source: 'CNF',
          portions: [
            {
              description: ' 1 CUP ',
              gramWeight: '160',
              volumeAmount: '1',
              volumeUnit: 'cup',
            },
            {
              description: '1 potato',
              gramWeight: '213',
              volumeAmount: null,
              volumeUnit: null,
            },
            {
              description: '125 mL',
              gramWeight: '130',
              volumeAmount: '125',
              volumeUnit: 'mL',
            },
          ],
        }),
      ],
      DEFAULT_LINKED_FOOD_SOURCE_PRIORITY,
      [],
    );
    expect(combined?.portions.map((portion) => portion.description)).toEqual([
      '1 cup',
      '1 potato',
    ]);
    expect(combined?.portions[0]?.suppliedFoodId).toBe(USDA);
    expect(combined?.portions[1]?.suppliedFoodId).toBe(CNF);
  });

  it('rebuilds from remaining sources when one source is withdrawn', () => {
    const combined = combineLinkedFoodProfile(
      [
        member({
          foodId: USDA,
          source: 'USDA_FDC',
          nutrients: [{ nutrientId: 'cal', amountPer100g: '77' }],
        }),
        member({
          foodId: CNF,
          source: 'CNF',
          nutrients: [
            { nutrientId: 'cal', amountPer100g: '70' },
            { nutrientId: 'vit', amountPer100g: '19' },
          ],
        }),
      ],
      DEFAULT_LINKED_FOOD_SOURCE_PRIORITY,
      ['USDA_FDC'],
    );
    expect(combined?.nutrients).toEqual([
      {
        nutrientId: 'cal',
        amountPer100g: '70',
        suppliedSource: 'CNF',
        suppliedFoodId: CNF,
      },
      {
        nutrientId: 'vit',
        amountPer100g: '19',
        suppliedSource: 'CNF',
        suppliedFoodId: CNF,
      },
    ]);
  });
});
