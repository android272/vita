import { describe, expect, it } from 'vitest';
import {
  InvalidFoodBodyError,
  parseCreateFoodBody,
  parseFoodId,
  parseUpdateFoodBody,
} from './food-body.js';

describe('parseCreateFoodBody', () => {
  it('accepts a custom food with no nutrition and a free-form category', () => {
    expect(
      parseCreateFoodBody({
        name: '  Household vinegar  ',
        category: 'cleaning supplies',
        description: '',
      }),
    ).toEqual({
      name: 'Household vinegar',
      description: null,
      category: 'cleaning supplies',
      brand: null,
      nutrients: [],
      portions: [],
    });
  });

  it('accepts nutrients and a volume portion', () => {
    expect(
      parseCreateFoodBody({
        name: 'Honey',
        category: 'herbs',
        source: 'USER',
        nutrients: [
          {
            code: 'energy_kcal',
            name: 'Energy',
            unit: 'kcal',
            amountPer100g: '304.000000',
          },
        ],
        portions: [
          {
            description: '1 cup',
            gramWeight: 340,
            volumeAmount: '1',
            volumeUnit: 'cup',
          },
        ],
      }),
    ).toMatchObject({
      category: 'herbs',
      nutrients: [
        {
          code: 'ENERGY_KCAL',
          name: 'Energy',
          unit: 'kcal',
          amountPer100g: '304',
        },
      ],
      portions: [
        {
          description: '1 cup',
          gramWeight: '340',
          volumeAmount: '1',
          volumeUnit: 'cup',
        },
      ],
    });
  });

  it('rejects an imported source, a client source id, and domain tags', () => {
    expect(() =>
      parseCreateFoodBody({ name: 'Butter', source: 'USDA_FDC' }),
    ).toThrow('Custom foods are created with source USER.');
    expect(() =>
      parseCreateFoodBody({ name: 'Butter', sourceId: '123' }),
    ).toThrow('sourceId is generated for custom foods.');
    expect(() =>
      parseCreateFoodBody({
        name: 'Soap',
        category: 'cleaning',
        tags: ['cleaning'],
      }),
    ).toThrow('Domain tags are not part of the food catalog.');
    expect(() => parseCreateFoodBody({ name: 'Soap', edible: true })).toThrow(
      InvalidFoodBodyError,
    );
  });

  it('rejects bad amounts and unpaired volume', () => {
    expect(() =>
      parseCreateFoodBody({
        name: 'Salt',
        nutrients: [
          { code: 'NA', name: 'Sodium', unit: 'mg', amountPer100g: -1 },
        ],
      }),
    ).toThrow('amountPer100g cannot be negative.');
    expect(() =>
      parseCreateFoodBody({
        name: 'Salt',
        portions: [
          {
            description: '1 tsp',
            gramWeight: 0,
            volumeAmount: 1,
            volumeUnit: 'tsp',
          },
        ],
      }),
    ).toThrow('gramWeight must be greater than zero.');
    expect(() =>
      parseCreateFoodBody({
        name: 'Salt',
        portions: [
          { description: 'pinch', gramWeight: '1', volumeUnit: 'tsp' },
        ],
      }),
    ).toThrow('volumeAmount and volumeUnit must be set together.');
    expect(() =>
      parseCreateFoodBody({
        name: 'Salt',
        portions: [
          {
            description: '1 g',
            gramWeight: '1',
            volumeAmount: '1',
            volumeUnit: 'g',
          },
        ],
      }),
    ).toThrow('volumeUnit must be a volume unit');
  });
});

describe('parseUpdateFoodBody', () => {
  it('clears category and replaces nutrients when those fields are present', () => {
    expect(
      parseUpdateFoodBody({
        category: null,
        nutrients: [],
      }),
    ).toEqual({ category: null, nutrients: [] });
  });

  it('rejects an empty update and a source change', () => {
    expect(() => parseUpdateFoodBody({ householdId: 'abc' })).toThrow(
      'Food update is empty.',
    );
    expect(() => parseUpdateFoodBody({ source: 'VITA', name: 'Same' })).toThrow(
      'Food source cannot be changed.',
    );
  });
});

describe('parseFoodId', () => {
  it('lowercases a UUID and rejects anything else', () => {
    expect(parseFoodId('AAAAAAAA-BBBB-4CCC-8DDD-EEEEEEEEEEEE')).toBe(
      'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    );
    expect(() => parseFoodId('butter')).toThrow('Food id must be a UUID.');
  });
});
