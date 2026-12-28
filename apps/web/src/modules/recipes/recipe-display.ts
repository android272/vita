import {
  InvalidServingsScaleError,
  formatIngredientAmountView,
  scaleIngredientAmount,
  scaleServings,
} from '@vita/core';
import type {
  ModuleUnitSystemDetail,
  RecipeHeadingResponse,
  RecipeIngredientResponse,
  RecipeNutritionResponse,
  RecipeResponse,
  UnitSystem,
} from '@vita/core';
import {
  normalizeNutritionUnit,
  readNutritionDisplayTier,
  type NutritionFactsNutrient,
} from '../../lib/nutrition-facts';
import { recipePartialNutritionNote } from '../../lib/nutrition-partial';
import {
  IncompatibleDimensionError,
  InvalidAmountError,
  NonConvertibleUnitError,
  UnknownUnitError,
  displayQuantity,
  formatQuantity,
  getUnit,
  isUnitId,
  type Quantity,
  resolveUnitSystemForDimension,
  settingDimensionFor,
} from '@vita/units';

export type UnitDisplayChoice = 'resolved' | UnitSystem;

export interface RecipeListFilters {
  q: string;
  tag: string;
  maxTotalMinutes: string;
}

export interface PresentedIngredient {
  id: string;
  name: string;
  note: string | null;
  quantityText: string;
  /** The unit is not a convertible kitchen unit, so the entered text is kept. */
  keptAsEntered: boolean;
}

export interface RecipeGroupSection<T> {
  heading: string | null;
  items: T[];
}

export type ShownNutrient = NutritionFactsNutrient;

export function emptyFilters(): RecipeListFilters {
  return { q: '', tag: '', maxTotalMinutes: '' };
}

export function filtersFromWorkspace(filters: {
  [key: string]: string;
}): RecipeListFilters {
  return {
    q: filters.q ?? '',
    tag: filters.tag ?? '',
    maxTotalMinutes: filters.maxTotalMinutes ?? '',
  };
}

/** Whole minutes, or null when the field is empty. Throws when it is not. */
export function maxTotalMinutes(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (!/^(0|[1-9]\d*)$/u.test(trimmed)) {
    throw new Error('Max total time must be a whole number of minutes.');
  }
  return Number(trimmed);
}

export function totalMinutes(
  prepMinutes: number | null,
  cookMinutes: number | null,
  extraTimes: readonly { minutes: number }[] = [],
): number | null {
  if (prepMinutes === null && cookMinutes === null && extraTimes.length === 0) {
    return null;
  }
  return (
    (prepMinutes ?? 0) +
    (cookMinutes ?? 0) +
    extraTimes.reduce((sum, extraTime) => sum + extraTime.minutes, 0)
  );
}

export interface RecipeTimeEntry {
  key: string;
  label: string;
  minutes: number;
}

/**
 * Time rows for the recipe view timeline.
 * Missing prep or cook is omitted. Extra times keep their stored order.
 * Total is included when any time is present.
 */
export function recipeTimeEntries(
  prepMinutes: number | null,
  cookMinutes: number | null,
  extraTimes: readonly { id: string; name: string; minutes: number }[] = [],
): RecipeTimeEntry[] {
  const entries: RecipeTimeEntry[] = [];
  if (prepMinutes !== null) {
    entries.push({ key: 'prep', label: 'Prep', minutes: prepMinutes });
  }
  if (cookMinutes !== null) {
    entries.push({ key: 'cook', label: 'Cook', minutes: cookMinutes });
  }
  for (const extraTime of extraTimes) {
    entries.push({
      key: extraTime.id,
      label: extraTime.name,
      minutes: extraTime.minutes,
    });
  }
  const total = totalMinutes(prepMinutes, cookMinutes, extraTimes);
  if (total !== null) {
    entries.push({ key: 'total', label: 'Total', minutes: total });
  }
  return entries;
}

export function isSubRecipeDisplayUnit(unit: string): boolean {
  const key = unit.trim().toLowerCase();
  return (
    key === 'batch' ||
    key === 'batches' ||
    key === 'serving' ||
    key === 'servings'
  );
}

export function subRecipeUnitLabel(unit: string, amountText: string): string {
  const key = unit.trim().toLowerCase();
  const batch = key === 'batch' || key === 'batches';
  const amount = Number(amountText);
  const singular =
    amountText === '1' ||
    (Number.isFinite(amount) && amount <= 1) ||
    /^[½⅓⅔¼¾⅛⅜⅝⅞]$/u.test(amountText) ||
    /^1\/\d+$/.test(amountText);
  if (batch) {
    return singular ? 'batch' : 'batches';
  }
  return singular ? 'serving' : 'servings';
}

/** Times shown under a sub-recipe heading. Missing values are omitted. */
export function subRecipeTimeParts(
  prepMinutes: number | null,
  cookMinutes: number | null,
  extraTimes: readonly { name: string; minutes: number }[] = [],
): string[] {
  const parts: string[] = [];
  if (prepMinutes !== null) {
    parts.push(`Prep ${formatDuration(prepMinutes)}`);
  }
  if (cookMinutes !== null) {
    parts.push(`Cook ${formatDuration(cookMinutes)}`);
  }
  for (const extraTime of extraTimes) {
    parts.push(`${extraTime.name} ${formatDuration(extraTime.minutes)}`);
  }
  const total = totalMinutes(prepMinutes, cookMinutes, extraTimes);
  if (total !== null) {
    parts.push(`Total ${formatDuration(total)}`);
  }
  return parts;
}

/** Narrow screens show only the total when the full timing line would crowd. */
export function subRecipeTotalPart(
  prepMinutes: number | null,
  cookMinutes: number | null,
  extraTimes: readonly { minutes: number }[] = [],
): string | null {
  const total = totalMinutes(prepMinutes, cookMinutes, extraTimes);
  return total === null ? null : `Total ${formatDuration(total)}`;
}

/** Format a stored cook timestamp in the viewer's local time zone. */
export function formatLastCooked(iso: string): string {
  const cookedAt = new Date(iso);
  if (Number.isNaN(cookedAt.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(cookedAt);
}

export function formatDuration(minutes: number | null): string {
  if (minutes === null || !Number.isInteger(minutes) || minutes < 0) {
    return 'Not set';
  }
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const hourLabel = hours === 1 ? '1 hr' : `${hours} hr`;
  if (rest === 0) {
    return hourLabel;
  }
  return `${hourLabel} ${rest} min`;
}

export function formatServings(servings: string): string {
  if (servings === '1') {
    return '1 serving';
  }
  return `${servings} servings`;
}

export function httpUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' || url.protocol === 'http:') {
      return url.href;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Scale ingredient quantities from the recipe's stored servings.
 * The result keeps line order. An invalid target throws `InvalidServingsScaleError`.
 */
export function scaleIngredientQuantities(
  recipe: Pick<RecipeResponse, 'servings' | 'ingredients'>,
  toServings: string,
): {
  factor: string;
  toServings: string;
  quantities: ReadonlyMap<string, string>;
} {
  const scaled = scaleServings({
    fromServings: recipe.servings,
    toServings,
    lines: recipe.ingredients.map((ingredient) => ({
      id: ingredient.id,
      quantity: ingredient.quantity,
    })),
  });
  const quantities = new Map<string, string>();
  for (const ingredient of recipe.ingredients) {
    const amount = scaleIngredientAmount({
      display: ingredient.quantityDisplay || ingredient.quantity,
      format: ingredient.quantityFormat ?? 'decimal',
      numerator: ingredient.quantityNumerator || '1',
      denominator: ingredient.quantityDenominator || '1',
      quantity: ingredient.quantity,
      fromServings: recipe.servings,
      toServings,
    });
    quantities.set(ingredient.id, amount.quantity);
  }
  return {
    factor: scaled.factor,
    toServings: scaled.toServings,
    quantities,
  };
}

export function stepServings(current: string, delta: 1 | -1): string {
  const parsed = scaleServings({
    fromServings: '1',
    toServings: '1',
    lines: [{ id: 'servings', quantity: current }],
  });
  const quantity = parsed.lines[0]?.quantity;
  if (quantity === undefined) {
    throw new InvalidServingsScaleError(
      'Enter a number of servings greater than zero.',
    );
  }
  const next = Number(quantity) + delta;
  if (!Number.isFinite(next) || next <= 0) {
    throw new InvalidServingsScaleError('Servings must be greater than zero.');
  }
  const stepped = scaleServings({
    fromServings: '1',
    toServings: '1',
    lines: [{ id: 'servings', quantity: String(next) }],
  });
  const text = stepped.lines[0]?.quantity;
  if (text === undefined) {
    throw new InvalidServingsScaleError('Servings must be greater than zero.');
  }
  return text;
}

/**
 * System used to display one ingredient.
 * `resolved` follows the recipe, then the recipes module, then the instance,
 * one dimension at a time. A chosen system applies to every convertible unit.
 * Count units return null because they do not convert.
 */
export function displaySystemForUnit(
  unit: string,
  choice: UnitDisplayChoice,
  recipeSystem: UnitSystem | null,
  settings: ModuleUnitSystemDetail | null,
): UnitSystem | null {
  if (!isUnitId(unit)) {
    return null;
  }
  const dimension = settingDimensionFor(getUnit(unit).dimension);
  if (dimension === null) {
    return null;
  }
  if (choice === 'IMPERIAL' || choice === 'METRIC') {
    return choice;
  }
  if (settings === null) {
    return recipeSystem;
  }
  return resolveUnitSystemForDimension(dimension, {
    recipeOverride: recipeSystem,
    moduleOverride: settings.overrides,
    instanceDefault: settings.defaults,
  });
}

/**
 * Show a scaled quantity in `system`.
 * A unit already in that system keeps its unit, so 2 cups stays 2 cups.
 * A unit from the other system uses `displayQuantity`.
 * Count units and unknown or unconvertible units keep the entered unit and
 * the scaled number, so the line is never dropped.
 */
export function presentQuantity(
  quantity: string,
  unit: string,
  system: UnitSystem | null,
): { quantityText: string; keptAsEntered: boolean } {
  const amount = Number(quantity);
  if (!Number.isFinite(amount)) {
    return {
      quantityText: joinQuantity(quantity, unit),
      keptAsEntered: true,
    };
  }
  if (isSubRecipeDisplayUnit(unit)) {
    return {
      quantityText: joinQuantity(quantity, subRecipeUnitLabel(unit, quantity)),
      keptAsEntered: false,
    };
  }
  if (!isUnitId(unit)) {
    return {
      quantityText: joinQuantity(quantity, unit),
      keptAsEntered: true,
    };
  }
  const definition = getUnit(unit);
  if (definition.dimension === 'count' || !definition.convertible) {
    return {
      quantityText: formatKitchenQuantity({ amount, unit }),
      keptAsEntered: false,
    };
  }
  if (
    system === null ||
    definition.system === null ||
    definition.system === system
  ) {
    return {
      quantityText: formatKitchenQuantity({ amount, unit }),
      keptAsEntered: false,
    };
  }
  try {
    return {
      quantityText: formatKitchenQuantity(
        displayQuantity({ amount, unit }, system),
      ),
      keptAsEntered: false,
    };
  } catch (error: unknown) {
    if (isKeptUnitError(error)) {
      return {
        quantityText: formatKitchenQuantity({ amount, unit }),
        keptAsEntered: true,
      };
    }
    throw error;
  }
}

function formatKitchenQuantity(value: Quantity): string {
  return formatQuantity(value, { style: 'name' });
}

export function presentIngredients(
  ingredients: readonly RecipeIngredientResponse[],
  quantities: ReadonlyMap<string, string>,
  choice: UnitDisplayChoice,
  recipeSystem: UnitSystem | null,
  settings: ModuleUnitSystemDetail | null,
  servings?: { fromServings: string; toServings: string },
): PresentedIngredient[] {
  return [...ingredients]
    .sort((left, right) => left.position - right.position)
    .map((ingredient) => {
      const scaledDecimal =
        quantities.get(ingredient.id) ?? ingredient.quantity;
      const system = displaySystemForUnit(
        ingredient.unit,
        choice,
        recipeSystem,
        settings,
      );
      const presented = presentScaledIngredient(
        ingredient,
        scaledDecimal,
        servings,
        system,
      );
      return {
        id: ingredient.id,
        name: ingredient.name,
        note: ingredient.note,
        quantityText: presented.quantityText,
        keptAsEntered: presented.keptAsEntered,
      };
    });
}

export function groupRecipeSections<T extends { position: number }>(
  rows: readonly T[],
  headings: readonly RecipeHeadingResponse[] | undefined,
): RecipeGroupSection<T>[] {
  const orderedRows = [...rows].sort(
    (left, right) => left.position - right.position,
  );
  const orderedHeadings = [...(headings ?? [])].sort((left, right) => {
    if (left.beforeIndex !== right.beforeIndex) {
      return left.beforeIndex - right.beforeIndex;
    }
    return left.position - right.position;
  });
  if (orderedHeadings.length === 0) {
    return [{ heading: null, items: orderedRows }];
  }
  const sections: RecipeGroupSection<T>[] = [];
  let headingIndex = 0;
  let current: RecipeGroupSection<T> = { heading: null, items: [] };
  for (let index = 0; index <= orderedRows.length; index += 1) {
    while (
      headingIndex < orderedHeadings.length &&
      orderedHeadings[headingIndex] !== undefined &&
      orderedHeadings[headingIndex]!.beforeIndex === index
    ) {
      if (current.heading !== null || current.items.length > 0) {
        sections.push(current);
      }
      current = {
        heading: orderedHeadings[headingIndex]!.name,
        items: [],
      };
      headingIndex += 1;
    }
    const row = orderedRows[index];
    if (row !== undefined) {
      current.items.push(row);
    }
  }
  if (current.heading !== null || current.items.length > 0) {
    sections.push(current);
  }
  return sections;
}

function presentScaledIngredient(
  ingredient: RecipeIngredientResponse,
  scaledDecimal: string,
  servings: { fromServings: string; toServings: string } | undefined,
  system: UnitSystem | null,
): { quantityText: string; keptAsEntered: boolean } {
  const converted = presentQuantity(scaledDecimal, ingredient.unit, system);
  if (isSubRecipeDisplayUnit(ingredient.unit)) {
    const scaled =
      servings === undefined
        ? {
            view: formatIngredientAmountView(
              ingredient.quantityDisplay || ingredient.quantity,
              ingredient.quantityFormat ?? 'decimal',
            ),
          }
        : scaleIngredientAmount({
            display: ingredient.quantityDisplay || ingredient.quantity,
            format: ingredient.quantityFormat ?? 'decimal',
            numerator: ingredient.quantityNumerator || '1',
            denominator: ingredient.quantityDenominator || '1',
            quantity: ingredient.quantity,
            fromServings: servings.fromServings,
            toServings: servings.toServings,
          });
    return {
      quantityText: joinQuantity(
        scaled.view,
        subRecipeUnitLabel(ingredient.unit, scaled.view),
      ),
      keptAsEntered: false,
    };
  }
  if (!isUnitId(ingredient.unit)) {
    return converted;
  }
  const definition = getUnit(ingredient.unit);
  const unitChanged =
    definition.dimension !== 'count' &&
    definition.convertible &&
    system !== null &&
    definition.system !== null &&
    definition.system !== system;
  if (unitChanged) {
    return converted;
  }
  const scaled =
    servings === undefined
      ? {
          view: formatIngredientAmountView(
            ingredient.quantityDisplay || ingredient.quantity,
            ingredient.quantityFormat ?? 'decimal',
          ),
        }
      : scaleIngredientAmount({
          display: ingredient.quantityDisplay || ingredient.quantity,
          format: ingredient.quantityFormat ?? 'decimal',
          numerator: ingredient.quantityNumerator || '1',
          denominator: ingredient.quantityDenominator || '1',
          quantity: ingredient.quantity,
          fromServings: servings.fromServings,
          toServings: servings.toServings,
        });
  return {
    quantityText: joinQuantity(
      scaled.view,
      unitLabel(ingredient.unit, scaled.view),
    ),
    keptAsEntered: false,
  };
}

function unitLabel(unit: string, amountText: string): string {
  if (!isUnitId(unit)) {
    return unit;
  }
  const definition = getUnit(unit);
  const amount = Number(amountText);
  if (amountText === '1' || (Number.isFinite(amount) && amount <= 1)) {
    return definition.singular;
  }
  if (/^[½⅓⅔¼¾⅛⅜⅝⅞]$/u.test(amountText) || /^1\/\d+$/.test(amountText)) {
    return definition.singular;
  }
  return definition.plural;
}

/**
 * Nutrition totals follow the servings scaler.
 * Per-serving values stay the stored per-serving amounts: the batch and the
 * serving count change together. The `servings` query on the nutrition
 * endpoint only changes the divisor, which would disagree with scaled amounts.
 */
export function shownNutrients(
  nutrition: RecipeNutritionResponse,
  factor: string,
): ShownNutrient[] {
  const perServing = new Map(
    (nutrition.perServing ?? []).map((item) => [item.code, item]),
  );
  return nutrition.perRecipe.map((item) => {
    const each = perServing.get(item.code);
    const total = scaleNutrientAmount(item.amount, factor);
    return {
      code: item.code,
      name: item.name,
      unit: normalizeNutritionUnit(item.unit),
      displayTier: readNutritionDisplayTier(item.displayTier),
      parentCode: item.parentCode,
      displayOrder: item.displayOrder,
      amount: each === undefined ? null : finiteAmount(each.amount),
      secondaryAmount: total,
      partial: item.status === 'partial' || each?.status === 'partial',
    };
  });
}

export function partialNutritionNote(
  nutrition: RecipeNutritionResponse,
): string | null {
  return recipePartialNutritionNote(nutrition);
}

function finiteAmount(amount: number): number | null {
  if (!Number.isFinite(amount)) {
    return null;
  }
  return amount;
}

function scaleNutrientAmount(amount: number, factor: string): number | null {
  if (!Number.isFinite(amount) || amount < 0) {
    return null;
  }
  if (factor === '1') {
    return amount;
  }
  try {
    const scaled = scaleServings({
      fromServings: '1',
      toServings: factor,
      lines: [{ id: 'n', quantity: amountToDecimal(amount) }],
    });
    const text = scaled.lines[0]?.quantity;
    if (text === undefined) {
      return null;
    }
    const value = Number(text);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function amountToDecimal(amount: number): string {
  const fixed = amount.toFixed(6);
  if (fixed.includes('e') || fixed.includes('E')) {
    throw new InvalidServingsScaleError('Nutrient amount cannot be scaled.');
  }
  const [whole, fraction = ''] = fixed.split('.');
  const trimmed = fraction.replace(/0+$/u, '');
  return trimmed === '' ? (whole ?? '0') : `${whole}.${trimmed}`;
}

function joinQuantity(quantity: string, unit: string): string {
  const amount = quantity.trim();
  const name = unit.trim();
  if (amount === '') {
    return name;
  }
  if (name === '') {
    return amount;
  }
  return `${amount} ${name}`;
}

function isKeptUnitError(error: unknown): boolean {
  return (
    error instanceof UnknownUnitError ||
    error instanceof NonConvertibleUnitError ||
    error instanceof IncompatibleDimensionError ||
    error instanceof InvalidAmountError
  );
}
