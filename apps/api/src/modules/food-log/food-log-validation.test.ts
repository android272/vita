import { describe, expect, it } from 'vitest';
import { parseCreateEntry, parseTotalsQuery } from './food-log-body.js';
import { FoodLogInputError } from './food-log.error.js';

const actor = '00000000-0000-4000-8000-000000000022';
const recipeId = '00000000-0000-4000-8000-000000000030';
const foodId = '00000000-0000-4000-8000-000000000031';

describe('food log request validation', () => {
  it('defaults the eater to the signed-in member and servings to 1 for a recipe', () => {
    const parsed = parseCreateEntry(
      {
        eatenAt: '2026-12-24T12:00:00.000Z',
        recipeId,
      },
      actor,
    );
    expect(parsed.draft).toMatchObject({
      userId: actor,
      recipeId,
      foodId: null,
      title: null,
      servings: '1',
    });
  });

  it('requires a quantity and unit when logging a food', () => {
    expect(() =>
      parseCreateEntry(
        { eatenAt: '2026-12-24', foodId, quantity: '10' },
        actor,
      ),
    ).toThrow(FoodLogInputError);
  });

  it('requires a recipe, a food, or a title', () => {
    expect(() =>
      parseCreateEntry({ eatenAt: '2026-12-24T08:00:00.000Z' }, actor),
    ).toThrow('A food log entry needs a recipe, a food, or a title.');
  });

  it('requires a totals date', () => {
    expect(() => parseTotalsQuery({})).toThrow('date is required.');
    expect(parseTotalsQuery({ date: '2026-12-24' }).date).toBe('2026-12-24');
  });
});
