import { describe, expect, it } from 'vitest';
import {
  recipeTimeEntries,
  subRecipeTimeParts,
  subRecipeTotalPart,
  totalMinutes,
} from './recipe-display';

describe('recipe times', () => {
  it('adds extra times into the total', () => {
    expect(totalMinutes(15, 30)).toBe(45);
    expect(totalMinutes(15, 30, [{ minutes: 20 }, { minutes: 10 }])).toBe(75);
    expect(totalMinutes(null, null, [{ minutes: 12 }])).toBe(12);
    expect(totalMinutes(null, null)).toBeNull();
  });

  it('lists extra times on the sub-recipe timing line and totals them', () => {
    expect(
      subRecipeTimeParts(20, 25, [{ name: 'Chill', minutes: 30 }]),
    ).toEqual([
      'Prep 20 min',
      'Cook 25 min',
      'Chill 30 min',
      'Total 1 hr 15 min',
    ]);
    expect(subRecipeTotalPart(20, 25, [{ minutes: 30 }])).toBe(
      'Total 1 hr 15 min',
    );
  });

  it('builds timeline times in order and omits missing values', () => {
    expect(
      recipeTimeEntries(15, 30, [
        { id: 'marinate', name: 'Marinate', minutes: 20 },
        { id: 'rest', name: 'Rest', minutes: 10 },
      ]),
    ).toEqual([
      { key: 'prep', label: 'Prep', minutes: 15 },
      { key: 'cook', label: 'Cook', minutes: 30 },
      { key: 'marinate', label: 'Marinate', minutes: 20 },
      { key: 'rest', label: 'Rest', minutes: 10 },
      { key: 'total', label: 'Total', minutes: 75 },
    ]);
    expect(recipeTimeEntries(15, null)).toEqual([
      { key: 'prep', label: 'Prep', minutes: 15 },
      { key: 'total', label: 'Total', minutes: 15 },
    ]);
    expect(recipeTimeEntries(null, null)).toEqual([]);
  });
});
