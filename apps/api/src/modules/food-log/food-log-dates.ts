import { FoodLogInputError } from './food-log.error.js';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const INSTANT =
  /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Food log days are UTC calendar days.
 * `GET /food-log/totals?date=` and date-only list bounds use this zone so a
 * local offset cannot move an entry onto another day.
 */

export function parseCalendarDate(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    throw new FoodLogInputError(`${label} must be YYYY-MM-DD.`);
  }
  const iso = value.trim();
  const match = DATE.exec(iso);
  if (match === null) {
    throw new FoodLogInputError(`${label} must be YYYY-MM-DD.`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.toISOString().slice(0, 10) !== iso) {
    throw new FoodLogInputError(`${label} must be YYYY-MM-DD.`);
  }
  return iso;
}

export function utcDayStart(isoDate: string): Date {
  return new Date(`${parseCalendarDate(isoDate, 'Date')}T00:00:00.000Z`);
}

export function utcDayEnd(isoDate: string): Date {
  return new Date(`${parseCalendarDate(isoDate, 'Date')}T23:59:59.999Z`);
}

export function parseEatenAt(value: unknown): Date {
  if (typeof value !== 'string') {
    throw new FoodLogInputError(
      'eatenAt must be an ISO-8601 timestamp or YYYY-MM-DD.',
    );
  }
  const text = value.trim();
  if (DATE.test(text)) {
    return utcDayStart(parseCalendarDate(text, 'eatenAt'));
  }
  if (!INSTANT.test(text)) {
    throw new FoodLogInputError(
      'eatenAt must be an ISO-8601 timestamp or YYYY-MM-DD.',
    );
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) {
    throw new FoodLogInputError(
      'eatenAt must be an ISO-8601 timestamp or YYYY-MM-DD.',
    );
  }
  return parsed;
}

export function parseListBound(
  value: unknown,
  label: string,
  edge: 'start' | 'end',
): Date {
  if (typeof value !== 'string') {
    throw new FoodLogInputError(
      `${label} must be YYYY-MM-DD or an ISO-8601 timestamp.`,
    );
  }
  const text = value.trim();
  if (DATE.test(text)) {
    const day = parseCalendarDate(text, label);
    return edge === 'start' ? utcDayStart(day) : utcDayEnd(day);
  }
  return parseEatenAt(text);
}
