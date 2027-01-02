import { describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { decimalToApi, toFoodRecord } from './food-record.js';
import { visibleFoodWhere } from './food.repository.js';

const FOOD_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const HOUSEHOLD_ID = '11111111-2222-4333-8444-555555555555';

describe('visibleFoodWhere', () => {
  it('hides soft-deleted rows and other households custom foods', () => {
    expect(visibleFoodWhere(FOOD_ID, HOUSEHOLD_ID)).toEqual({
      id: FOOD_ID,
      entityKind: 'food',
      foodProfile: { isNot: null },
      deletedAt: null,
      OR: [
        {
          householdId: HOUSEHOLD_ID,
          sourceRecords: { some: { sourceCode: 'USER' } },
        },
        {
          householdId: null,
          sourceRecords: {
            some: {
              sourceCode: {
                in: ['USDA_FDC', 'CNF', 'OPEN_FOOD_FACTS', 'VITA'],
              },
            },
          },
        },
      ],
    });
  });
});

describe('toFoodRecord', () => {
  it('serializes decimals and leaves nutrition empty when there is none', () => {
    expect(decimalToApi(new Prisma.Decimal('1.50'))).toBe('1.5');
    expect(decimalToApi(new Prisma.Decimal('0'))).toBe('0');

    const record = toFoodRecord({
      id: FOOD_ID,
      householdId: HOUSEHOLD_ID,
      name: 'Baking soda',
      description: null,
      source: 'USER',
      sourceId: 'src',
      category: 'cleaning supplies',
      brand: null,
      createdById: null,
      nutrients: [],
      portions: [
        {
          id: 'portion',
          description: '1 cup',
          gramWeight: new Prisma.Decimal('220.5'),
          volumeAmount: new Prisma.Decimal('1'),
          volumeUnit: 'cup',
        },
      ],
      createdAt: new Date('2026-12-21T00:00:00.000Z'),
      updatedAt: new Date('2026-12-21T01:00:00.000Z'),
    });

    expect(record.category).toBe('cleaning supplies');
    expect(record.nutrients).toEqual([]);
    expect(record.portions[0]?.gramWeight).toBe('220.5');
    expect(record.createdAt).toBe('2026-12-21T00:00:00.000Z');
  });
});
