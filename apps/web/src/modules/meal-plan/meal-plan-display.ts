import type {
  JsonValue,
  MealPlanEntryResponse,
  MealSlotResponse,
} from '@vita/core';

export const MEAL_PLAN_WEEK_LENGTH = 7;
export const MEAL_PLAN_ROUTE = '/meal-plan';
export const NARROW_LAYOUT_QUERY = '(max-width: 767px)';

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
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

export interface MealPlanViewState {
  weekStart: string;
  selectedDate: string;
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

/** Monday of the week that contains `iso`. Weeks run Monday through Sunday. */
export function weekStartMonday(iso: string): string {
  const parsed = parseCalendarDate(iso);
  if (parsed === null) {
    throw new Error(`Date ${iso} could not be read.`);
  }
  const weekday = new Date(`${parsed}T00:00:00.000Z`).getUTCDay();
  const offset = weekday === 0 ? -6 : 1 - weekday;
  return addUtcDays(parsed, offset);
}

export function weekEnd(start: string): string {
  return addUtcDays(start, MEAL_PLAN_WEEK_LENGTH - 1);
}

export function weekDates(start: string): string[] {
  return Array.from({ length: MEAL_PLAN_WEEK_LENGTH }, (_, index) =>
    addUtcDays(start, index),
  );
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

export function formatShortDay(iso: string): string {
  const parsed = parseCalendarDate(iso);
  if (parsed === null) {
    return iso;
  }
  const date = new Date(`${parsed}T00:00:00.000Z`);
  const weekday = (WEEKDAY_LABELS[date.getUTCDay()] ?? iso).slice(0, 3);
  return `${weekday} ${date.getUTCDate()}`;
}

export function formatWeekRange(start: string): string {
  return `${formatDayLabel(start)} – ${formatDayLabel(weekEnd(start))}`;
}

export function daysBetween(start: string, end: string): number {
  const from = Date.parse(`${start}T00:00:00.000Z`);
  const to = Date.parse(`${end}T00:00:00.000Z`);
  return Math.round((to - from) / DAY_MS);
}

export function entryLabel(entry: MealPlanEntryResponse): string {
  if (entry.title !== null && entry.title.trim() !== '') {
    return entry.title;
  }
  if (entry.recipe !== null) {
    return entry.recipe.title;
  }
  if (entry.recipeId !== null) {
    return 'Recipe unavailable';
  }
  return 'Untitled meal';
}

export function entriesForCell(
  entries: readonly MealPlanEntryResponse[],
  date: string,
  slotId: string,
): MealPlanEntryResponse[] {
  return entries.filter(
    (entry) => entry.date === date && entry.slotId === slotId,
  );
}

export function sortedSlots(
  slots: readonly MealSlotResponse[],
): MealSlotResponse[] {
  return [...slots].sort(
    (left, right) =>
      left.sortOrder - right.sortOrder || left.name.localeCompare(right.name),
  );
}

export function defaultView(today: string = utcToday()): MealPlanViewState {
  const weekStart = weekStartMonday(today);
  return { weekStart, selectedDate: today };
}

export function viewFromWorkspace(
  filters: { [key: string]: JsonValue },
  today: string = utcToday(),
): MealPlanViewState {
  const fallback = defaultView(today);
  const weekStart =
    typeof filters.weekStart === 'string'
      ? parseCalendarDate(filters.weekStart)
      : null;
  const selectedDate =
    typeof filters.selectedDate === 'string'
      ? parseCalendarDate(filters.selectedDate)
      : null;
  const start =
    weekStart === null ? fallback.weekStart : weekStartMonday(weekStart);
  const selected =
    selectedDate !== null &&
    selectedDate >= start &&
    selectedDate <= weekEnd(start)
      ? selectedDate
      : start === fallback.weekStart
        ? fallback.selectedDate
        : start;
  return { weekStart: start, selectedDate: selected };
}

export function viewToWorkspace(view: MealPlanViewState): {
  weekStart: string;
  selectedDate: string;
} {
  return {
    weekStart: view.weekStart,
    selectedDate: view.selectedDate,
  };
}

export function positiveServings(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\d{1,10}(\.\d{1,6})?$/.test(trimmed)) {
    return null;
  }
  if (trimmed === '0' || /^0\.0+$/.test(trimmed)) {
    return null;
  }
  return trimmed;
}

export function formatServings(value: string): string {
  return value === '1' ? '1 serving' : `${value} servings`;
}

export function copyWeekNotice(copiedCount: number): string {
  if (copiedCount === 0) {
    return 'No meals were copied from the previous week. Existing meals on this week were kept.';
  }
  if (copiedCount === 1) {
    return 'Copied 1 meal from the previous week. Existing meals on this week were kept.';
  }
  return `Copied ${copiedCount} meals from the previous week. Existing meals on this week were kept.`;
}
