import { describe, expect, it } from 'vitest';
import {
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
});
