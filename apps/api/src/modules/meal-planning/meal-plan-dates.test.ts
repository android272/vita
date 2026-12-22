import { describe, expect, it } from 'vitest';
import { MealPlanInputError } from './meal-plan.error.js';
import {
  addDays,
  assertDateRange,
  copyWeekPlan,
  daysBetween,
  parseCalendarDate,
  weekEnd,
} from './meal-plan-dates.js';

describe('meal plan dates', () => {
  it('accepts a real calendar date and rejects a day that does not exist', () => {
    expect(parseCalendarDate('2024-02-29', 'Date')).toBe('2024-02-29');
    expect(parseCalendarDate(' 2026-03-02 ', 'Date')).toBe('2026-03-02');
    expect(() => parseCalendarDate('2026-02-29', 'Date')).toThrow(
      MealPlanInputError,
    );
    expect(() => parseCalendarDate('2026-13-01', 'Start date')).toThrow(
      'Start date must be YYYY-MM-DD.',
    );
    expect(() => parseCalendarDate('03/02/2026', 'Date')).toThrow(
      MealPlanInputError,
    );
  });

  it('adds days across month and year boundaries in UTC', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-03-02', -1)).toBe('2026-03-01');
    expect(daysBetween('2026-03-02', '2026-03-08')).toBe(6);
    expect(daysBetween('2026-03-08', '2026-03-02')).toBe(-6);
    expect(weekEnd('2026-03-02')).toBe('2026-03-08');
  });

  it('keeps an inclusive range inside 366 days', () => {
    expect(assertDateRange('2026-03-02', '2026-03-02')).toEqual({
      start: '2026-03-02',
      end: '2026-03-02',
    });
    expect(assertDateRange('2024-01-01', '2024-12-31')).toEqual({
      start: '2024-01-01',
      end: '2024-12-31',
    });
    expect(() => assertDateRange('2026-03-08', '2026-03-02')).toThrow(
      'The start date must be on or before the end date.',
    );
    expect(() => assertDateRange('2024-01-01', '2025-01-01')).toThrow(
      'Date range must be 366 days or fewer.',
    );
  });

  it('shifts a source week onto a target week without dropping or merging entries', () => {
    const source = [
      { id: 'a', date: '2026-03-02', slotId: 'breakfast' },
      { id: 'b', date: '2026-03-04', slotId: 'lunch' },
      { id: 'c', date: '2026-03-09', slotId: 'dinner' },
    ];

    const copied = copyWeekPlan(source, '2026-03-02', '2026-03-16');

    expect(copied).toEqual([
      { id: 'a', date: '2026-03-16', slotId: 'breakfast' },
      { id: 'b', date: '2026-03-18', slotId: 'lunch' },
    ]);
    expect(source[0]).toEqual({
      id: 'a',
      date: '2026-03-02',
      slotId: 'breakfast',
    });
    expect(copied).toHaveLength(2);
  });

  it('rejects copying a week onto the same start date', () => {
    expect(() => copyWeekPlan([], '2026-03-02', '2026-03-02')).toThrow(
      'Copy the week onto a different week.',
    );
  });

  it('keeps every source entry when the target week already has meals', () => {
    const source = [
      { date: '2026-03-02', slotId: 'dinner', title: 'Soup' },
      { date: '2026-03-03', slotId: 'dinner', title: 'Stew' },
    ];
    const alreadyThere = [
      { date: '2026-03-09', slotId: 'dinner', title: 'Already planned' },
    ];

    const copied = copyWeekPlan(source, '2026-03-02', '2026-03-09');

    expect(copied.map((entry) => entry.date)).toEqual([
      '2026-03-09',
      '2026-03-10',
    ]);
    expect(copied.map((entry) => entry.title)).toEqual(['Soup', 'Stew']);
    expect(alreadyThere).toEqual([
      { date: '2026-03-09', slotId: 'dinner', title: 'Already planned' },
    ]);
    expect([...alreadyThere, ...copied]).toHaveLength(3);
  });
});
