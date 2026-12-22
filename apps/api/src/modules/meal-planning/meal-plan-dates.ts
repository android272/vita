import { COPY_SAME_WEEK, MealPlanInputError } from './meal-plan.error.js';
import {
  MEAL_PLAN_MAX_RANGE_DAYS,
  MEAL_PLAN_WEEK_LENGTH,
} from './meal-plan.js';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;

/**
 * Calendar-day arithmetic for meal plans.
 * Dates are `YYYY-MM-DD` and math uses UTC so a timezone cannot shift the day.
 */

export function parseCalendarDate(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new MealPlanInputError(`${label} must be YYYY-MM-DD.`);
  }
  const iso = value.trim();
  const match = DATE.exec(iso);
  if (match === null) {
    throw new MealPlanInputError(`${label} must be YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.toISOString().slice(0, 10) !== iso) {
    throw new MealPlanInputError(`${label} must be YYYY-MM-DD.`);
  }
  return iso;
}

export function addDays(iso: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new Error('Day offset must be a whole number.');
  }
  const parsed = parseCalendarDate(iso, 'Date');
  const [year, month, day] = parsed.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`Date ${iso} could not be read.`);
  }
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

/** Whole calendar days from `start` to `end`. Negative when `end` is earlier. */
export function daysBetween(start: string, end: string): number {
  const from = Date.parse(`${start}T00:00:00.000Z`);
  const to = Date.parse(`${end}T00:00:00.000Z`);
  return Math.round((to - from) / DAY_MS);
}

export function assertDateRange(
  startValue: unknown,
  endValue: unknown,
): { start: string; end: string } {
  const start = parseCalendarDate(startValue, 'Start date');
  const end = parseCalendarDate(endValue, 'End date');
  const span = daysBetween(start, end);
  if (span < 0) {
    throw new MealPlanInputError(
      'The start date must be on or before the end date.',
    );
  }
  if (span > MEAL_PLAN_MAX_RANGE_DAYS - 1) {
    throw new MealPlanInputError(
      `Date range must be ${MEAL_PLAN_MAX_RANGE_DAYS} days or fewer.`,
    );
  }
  return { start, end };
}

export function weekEnd(start: string): string {
  return addDays(start, MEAL_PLAN_WEEK_LENGTH - 1);
}

/**
 * Plans the entries a week copy inserts.
 * The window is seven days starting at `sourceWeekStart`, including that day.
 * Each copy keeps its slot and shifts by the same number of days.
 * Entries outside the source window are left out.
 * This does not describe updates or deletes in the target week. Copying appends.
 */
export function copyWeekPlan<T extends { date: string }>(
  entries: readonly T[],
  sourceWeekStart: string,
  targetWeekStart: string,
): T[] {
  const source = parseCalendarDate(sourceWeekStart, 'Source week');
  const target = parseCalendarDate(targetWeekStart, 'Target week');
  if (source === target) {
    throw new MealPlanInputError(COPY_SAME_WEEK);
  }
  const end = weekEnd(source);
  const offset = daysBetween(source, target);
  return entries
    .filter((entry) => entry.date >= source && entry.date <= end)
    .map((entry) => ({ ...entry, date: addDays(entry.date, offset) }));
}
