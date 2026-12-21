import { InvalidServingsScaleError, scaleServings } from '@vita/core';
import type {
  ModuleUnitSystemDetail,
  RecipeIngredientResponse,
  RecipeNutritionResponse,
  RecipeResponse,
  UnitSystem,
} from '@vita/core';
import {
  IncompatibleDimensionError,
  InvalidAmountError,
  NonConvertibleUnitError,
  UnknownUnitError,
  displayQuantity,
  formatAmount,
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

export interface ShownNutrient {
  code: string;
  name: string;
  unit: string;
  total: string | null;
  perServing: string | null;
  partial: boolean;
}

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
): number | null {
  if (prepMinutes === null && cookMinutes === null) {
    return null;
  }
  return (prepMinutes ?? 0) + (cookMinutes ?? 0);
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
  return {
    factor: scaled.factor,
    toServings: scaled.toServings,
    quantities: new Map(scaled.lines.map((line) => [line.id, line.quantity])),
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
): PresentedIngredient[] {
  return [...ingredients]
    .sort((left, right) => left.position - right.position)
    .map((ingredient) => {
      const quantity = quantities.get(ingredient.id) ?? ingredient.quantity;
      const presented = presentQuantity(
        quantity,
        ingredient.unit,
        displaySystemForUnit(ingredient.unit, choice, recipeSystem, settings),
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
      unit: item.unit,
      total: total === null ? null : formatAmount(total, 2),
      perServing: each === undefined ? null : formatNutrientAmount(each.amount),
      partial: item.status === 'partial' || each?.status === 'partial',
    };
  });
}

export function partialNutritionLines(
  nutrition: RecipeNutritionResponse,
): string[] {
  if (nutrition.status !== 'partial') {
    return [];
  }
  const lines = nutrition.issues.map((issue) => {
    const name = issue.ingredientName ?? 'This recipe';
    const nutrient =
      issue.nutrientCode === null || issue.nutrientCode === ''
        ? ''
        : ` (${issue.nutrientCode})`;
    return `${name}${nutrient}: ${issue.message}`;
  });
  const named = new Set(
    nutrition.issues
      .map((issue) => issue.ingredientId)
      .filter((id): id is string => id !== null),
  );
  for (const ingredient of nutrition.ingredients) {
    if (
      ingredient.status === 'calculated' ||
      named.has(ingredient.ingredientId)
    ) {
      continue;
    }
    const reason =
      ingredient.status === 'uncalculated'
        ? 'This ingredient could not be calculated.'
        : 'This ingredient was only partly calculated.';
    lines.push(`${ingredient.name}: ${reason}`);
  }
  if (lines.length === 0) {
    lines.push(
      'The response did not name the missing ingredients or nutrients.',
    );
  }
  return lines;
}

function formatNutrientAmount(amount: number): string | null {
  if (!Number.isFinite(amount)) {
    return null;
  }
  return formatAmount(amount, 2);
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
