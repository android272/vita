import { describe, expect, it } from 'vitest';
import { MealPlanInputError } from './meal-plan.error.js';
import {
  readEntryDraft,
  readEntryMove,
  readEntryUpdate,
  readSlotDraft,
  readWeekCopy,
} from './meal-plan-validation.js';

const SLOT = '11111111-1111-4111-8111-111111111111';
const RECIPE = '22222222-2222-4222-8222-222222222222';

describe('meal plan validation', () => {
  it('accepts a recipe, free text, or both, and defaults servings to 1', () => {
    expect(
      readEntryDraft({ date: '2026-03-02', slotId: SLOT, recipeId: RECIPE }),
    ).toMatchObject({
      date: '2026-03-02',
      slotId: SLOT,
      recipeId: RECIPE,
      title: null,
      servings: '1',
      note: null,
    });
    expect(
      readEntryDraft({
        date: '2026-03-02',
        slotId: SLOT,
        title: '  Leftover   chili ',
        servings: '2.50',
        note: '',
      }),
    ).toMatchObject({
      recipeId: null,
      title: 'Leftover chili',
      servings: '2.5',
      note: null,
    });
    expect(
      readEntryDraft({
        date: '2026-03-02',
        slotId: SLOT,
        recipeId: RECIPE,
        title: 'Soup night',
      }).title,
    ).toBe('Soup night');
  });

  it('rejects a meal with neither a recipe nor a title', () => {
    expect(() => readEntryDraft({ date: '2026-03-02', slotId: SLOT })).toThrow(
      'A meal needs a recipe or a title.',
    );
    expect(() =>
      readEntryDraft({
        date: '2026-03-02',
        slotId: SLOT,
        recipeId: null,
        title: '   ',
      }),
    ).toThrow(MealPlanInputError);
  });

  it('rejects a move that changes nothing and an empty update', () => {
    expect(readEntryMove({ date: '2026-03-04' })).toEqual({
      date: '2026-03-04',
    });
    expect(readEntryMove({ slotId: SLOT }).slotId).toBe(SLOT);
    expect(() => readEntryMove({})).toThrow(
      'Move must include a date or a meal slot.',
    );
    expect(() => readEntryUpdate({})).toThrow(
      'Meal plan update must include a field to change.',
    );
  });

  it('reads a slot name and an optional sort order', () => {
    expect(readSlotDraft({ name: ' Brunch ' })).toEqual({
      name: 'Brunch',
      sortOrder: null,
    });
    expect(readSlotDraft({ name: 'Brunch', sortOrder: 4 }).sortOrder).toBe(4);
    expect(() => readSlotDraft({ name: '   ' })).toThrow('Name is required.');
  });

  it('reads the two week starts used by copy-week', () => {
    expect(
      readWeekCopy({
        sourceWeekStart: '2026-03-02',
        targetWeekStart: '2026-03-09',
      }),
    ).toEqual({
      sourceWeekStart: '2026-03-02',
      targetWeekStart: '2026-03-09',
    });
    expect(() => readWeekCopy({ sourceWeekStart: '2026-03-02' })).toThrow(
      'Target week is required.',
    );
  });
});
