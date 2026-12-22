import { describe, expect, it } from 'vitest';
import {
  addUtcDays,
  copyWeekNotice,
  formatServings,
  formatWeekRange,
  viewFromWorkspace,
  weekDates,
  weekStartMonday,
} from './meal-plan-display';
import { dropTargetFromElement } from './meal-plan-dnd';

describe('meal plan dates', () => {
  it('starts weeks on Monday and lists seven days', () => {
    expect(weekStartMonday('2026-12-22')).toBe('2026-12-21');
    expect(weekStartMonday('2026-12-21')).toBe('2026-12-21');
    expect(weekStartMonday('2026-12-27')).toBe('2026-12-21');
    expect(weekDates('2026-12-21')).toEqual([
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
      '2026-12-26',
      '2026-12-27',
    ]);
    expect(addUtcDays('2026-12-21', -7)).toBe('2026-12-14');
    expect(formatWeekRange('2026-12-21')).toContain('Monday, Dec 21');
  });

  it('restores a saved week and keeps the selected day inside it', () => {
    expect(
      viewFromWorkspace(
        { weekStart: '2026-12-22', selectedDate: '2026-12-24' },
        '2026-12-22',
      ),
    ).toEqual({ weekStart: '2026-12-21', selectedDate: '2026-12-24' });
  });

  it('uses singular serving for one portion', () => {
    expect(formatServings('1')).toBe('1 serving');
    expect(formatServings('2')).toBe('2 servings');
  });

  it('describes an append-only week copy', () => {
    expect(copyWeekNotice(0)).toContain(
      'Existing meals on this week were kept',
    );
    expect(copyWeekNotice(2)).toBe(
      'Copied 2 meals from the previous week. Existing meals on this week were kept.',
    );
  });
});

describe('meal plan drop targets', () => {
  it('reads the day and slot from the cell under the pointer', () => {
    const cell = document.createElement('div');
    cell.setAttribute('data-drop-date', '2026-12-22');
    cell.setAttribute('data-drop-slot', 'slot-dinner');
    const child = document.createElement('span');
    cell.append(child);
    expect(dropTargetFromElement(child)).toEqual({
      date: '2026-12-22',
      slotId: 'slot-dinner',
    });
    expect(dropTargetFromElement(document.createElement('div'))).toBeNull();
  });
});
