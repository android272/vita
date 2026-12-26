import type {
  FoodLogEntryResponse,
  FoodLogNutrientTotal,
  FoodLogTotalsResponse,
  JsonValue,
} from '@vita/core';
import { listUnits } from '@vita/units';
import {
  normalizeNutritionUnit,
  readNutritionDisplayTier,
  type NutritionFactsNutrient,
} from '../../lib/nutrition-facts';
import { foodLogPartialNutritionNote } from '../../lib/nutrition-partial';

export const FOOD_LOG_ROUTE = '/food-log';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAY_LABELS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;
const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface FoodLogViewState {
  date: string;
  userId: string | null;
}

export interface FoodLogTimeGroup {
  key: string;
  label: string;
  entries: FoodLogEntryResponse[];
}

export interface SelectChoice {
  value: string;
  label: string;
}

export function utcToday(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function parseCalendarDate(value: string): string | null {
  const match = DATE.exec(value);
  if (match === null) {
    return null;
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (date.toISOString().slice(0, 10) !== value) {
    return null;
  }
  return value;
}

export function addUtcDays(iso: string, days: number): string {
  const parsed = parseCalendarDate(iso);
  if (parsed === null) {
    throw new Error(`Date ${iso} could not be read.`);
  }
  const [year, month, day] = parsed.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) {
    throw new Error(`Date ${iso} could not be read.`);
  }
  return new Date(Date.UTC(year, month - 1, day + days))
    .toISOString()
    .slice(0, 10);
}

export function formatDayLabel(iso: string): string {
  const parsed = parseCalendarDate(iso);
  if (parsed === null) {
    return iso;
  }
  const date = new Date(`${parsed}T00:00:00.000Z`);
  const weekday = WEEKDAY_LABELS[date.getUTCDay()] ?? iso;
  const month = MONTH_LABELS[date.getUTCMonth()] ?? '';
  return `${weekday}, ${month} ${date.getUTCDate()}`;
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

export function timeInputValue(iso: string): string {
  return formatTime(iso);
}

export function eatenAtFromDayAndTime(date: string, time: string): string {
  const parsed = parseCalendarDate(date);
  if (parsed === null) {
    throw new Error(`Date ${date} could not be read.`);
  }
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (match === null) {
    throw new Error('Time must be HH:MM.');
  }
  return `${parsed}T${match[1]}:${match[2]}:00.000Z`;
}

export function defaultTimeForDay(
  date: string,
  now: Date = new Date(),
): string {
  if (date === utcToday(now)) {
    const hours = String(now.getUTCHours()).padStart(2, '0');
    const minutes = String(now.getUTCMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  }
  return '12:00';
}

export function entryLabel(entry: FoodLogEntryResponse): string {
  if (entry.title !== null && entry.title.trim() !== '') {
    return entry.title;
  }
  if (entry.recipe !== null) {
    return entry.recipe.title;
  }
  if (entry.food !== null) {
    return entry.food.name;
  }
  return 'Food log entry';
}

export function entryMeasure(entry: FoodLogEntryResponse): string | null {
  if (entry.servings !== null && entry.servings.trim() !== '') {
    return `${entry.servings} serving${entry.servings === '1' ? '' : 's'}`;
  }
  if (
    entry.quantity !== null &&
    entry.quantity.trim() !== '' &&
    entry.unit !== null &&
    entry.unit.trim() !== ''
  ) {
    return `${entry.quantity} ${entry.unit}`;
  }
  return null;
}

export function groupEntriesByTime(
  entries: readonly FoodLogEntryResponse[],
): FoodLogTimeGroup[] {
  const sorted = [...entries].sort((left, right) =>
    left.eatenAt.localeCompare(right.eatenAt),
  );
  const groups: FoodLogTimeGroup[] = [];
  for (const entry of sorted) {
    const key = formatTime(entry.eatenAt);
    const current = groups[groups.length - 1];
    if (current !== undefined && current.key === key) {
      current.entries.push(entry);
      continue;
    }
    groups.push({ key, label: key, entries: [entry] });
  }
  return groups;
}

export function formatNutrient(nutrient: FoodLogNutrientTotal): string {
  const amount =
    Number.isInteger(nutrient.amount) || Math.abs(nutrient.amount) >= 10
      ? String(Math.round(nutrient.amount * 10) / 10)
      : String(Math.round(nutrient.amount * 100) / 100);
  return `${amount} ${normalizeNutritionUnit(nutrient.unit)}`;
}

export function foodLogFactsNutrients(
  nutrients: readonly FoodLogNutrientTotal[],
): NutritionFactsNutrient[] {
  return nutrients.map((nutrient) => ({
    code: nutrient.code,
    name: nutrient.name,
    unit: normalizeNutritionUnit(nutrient.unit),
    displayTier: readNutritionDisplayTier(nutrient.displayTier),
    parentCode: nutrient.parentCode,
    displayOrder: nutrient.displayOrder,
    amount: Number.isFinite(nutrient.amount) ? nutrient.amount : null,
    partial: nutrient.status === 'partial',
  }));
}

export function partialNutritionNote(
  totals: FoodLogTotalsResponse,
): string | null {
  return foodLogPartialNutritionNote(totals);
}

export function unitChoices(): SelectChoice[] {
  return listUnits().map((unit) => ({
    value: unit.id,
    label: `${unit.singular} (${unit.id})`,
  }));
}

export function viewFromWorkspace(
  filters: { [key: string]: JsonValue },
  today: string,
  signedInUserId: string,
): FoodLogViewState {
  const dateValue = filters.date;
  const userValue = filters.userId;
  const date =
    typeof dateValue === 'string' ? parseCalendarDate(dateValue) : null;
  const userId =
    typeof userValue === 'string' && userValue.trim() !== ''
      ? userValue
      : signedInUserId;
  return {
    date: date ?? today,
    userId,
  };
}

export function viewToWorkspace(view: FoodLogViewState): {
  date: string;
  userId: string;
} {
  return {
    date: view.date,
    userId: view.userId ?? '',
  };
}

export function positiveDecimal(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\d{1,10}(\.\d{1,6})?$/.test(trimmed)) {
    return null;
  }
  if (Number(trimmed) <= 0) {
    return null;
  }
  return trimmed;
}
