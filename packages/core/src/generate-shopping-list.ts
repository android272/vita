/**
 * Pure shopping-list generation from planned meals.
 *
 * The function does not read a database, the filesystem, or the network.
 * Recipe lines are scaled by planned servings, matching foods combine across
 * compatible units, free-text lines merge by normalized name only when the
 * units convert, and pantry stock can be subtracted without going negative.
 */

import { convert, isUnitId, UnitError, type UnitId } from '@vita/units';
import { InvalidServingsScaleError, scaleServings } from './servings.js';

const FRACTION_DIGITS = 6;
const SCALE = 10n ** BigInt(FRACTION_DIGITS);
const DECIMAL = /^\d{1,12}(\.\d{1,12})?$/;

export class InvalidShoppingListGenerationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidShoppingListGenerationError';
  }
}

/** One recipe ingredient before servings scaling. */
export interface ShoppingGenerationIngredient {
  readonly foodId: string | null;
  readonly name: string;
  readonly quantity: string | number;
  readonly unit: string;
  readonly category?: string | null;
}

/** One planned meal. Title-only meals contribute no ingredients. */
export interface ShoppingGenerationMeal {
  readonly recipeServings: string | number;
  readonly plannedServings: string | number;
  readonly ingredients: readonly ShoppingGenerationIngredient[];
}

/** One pantry stock row. Locations stay separate; generation sums them. */
export interface ShoppingGenerationPantryStock {
  readonly foodId: string | null;
  readonly name: string;
  readonly quantity: string | number;
  readonly unit: string;
}

export interface GenerateShoppingListInput {
  readonly meals: readonly ShoppingGenerationMeal[];
  readonly pantry?: readonly ShoppingGenerationPantryStock[];
  /** When true, subtract compatible pantry stock. Default false. */
  readonly subtractPantry?: boolean;
}

/** One aggregated shopping line after merge and optional pantry subtraction. */
export interface GeneratedShoppingLine {
  readonly foodId: string | null;
  readonly name: string;
  readonly nameKey: string;
  readonly quantity: string;
  readonly unit: string;
  readonly category: string | null;
}

interface WorkingLine {
  foodId: string | null;
  name: string;
  nameKey: string;
  quantity: bigint;
  unit: string;
  category: string | null;
}

/** Trim, collapse whitespace, and lowercase. Matches shopping name keys. */
export function shoppingGenerationNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Aggregate planned meals into shopping lines.
 * Compatible units combine. Incompatible units stay as separate lines.
 * Pantry subtraction never produces a negative quantity and omits a line
 * that stock fully covers. Incompatible pantry units leave the line unchanged.
 */
export function generateShoppingList(
  input: GenerateShoppingListInput,
): GeneratedShoppingLine[] {
  if (!isInput(input)) {
    throw new InvalidShoppingListGenerationError(
      'Shopping list generation input must include meals.',
    );
  }
  const merged = mergeMeals(input.meals);
  const remaining =
    input.subtractPantry === true
      ? subtractPantry(merged, input.pantry ?? [])
      : merged;
  return remaining
    .filter((line) => line.quantity > 0n)
    .map((line) => ({
      foodId: line.foodId,
      name: line.name,
      nameKey: line.nameKey,
      quantity: formatScaled(line.quantity),
      unit: line.unit,
      category: line.category,
    }));
}

function mergeMeals(meals: readonly ShoppingGenerationMeal[]): WorkingLine[] {
  const lines: WorkingLine[] = [];
  for (const meal of meals) {
    if (!isMeal(meal)) {
      throw new InvalidShoppingListGenerationError(
        'Each meal must include recipeServings, plannedServings, and ingredients.',
      );
    }
    for (const ingredient of meal.ingredients) {
      assertIngredient(ingredient);
    }
    const scaled = scaleMeal(meal);
    for (const [index, ingredient] of meal.ingredients.entries()) {
      const name = ingredient.name.trim();
      const unit = ingredient.unit.trim();
      const scaledQuantity = scaled.get(index);
      if (scaledQuantity === undefined) {
        throw new InvalidShoppingListGenerationError(
          'Ingredient quantity could not be scaled.',
        );
      }
      addOrMerge(lines, {
        foodId: normalizeFoodId(ingredient.foodId),
        name,
        nameKey: shoppingGenerationNameKey(name),
        quantity: scaledQuantity,
        unit,
        category: normalizeCategory(ingredient.category),
      });
    }
  }
  return lines;
}

function scaleMeal(meal: ShoppingGenerationMeal): Map<number, bigint> {
  const scaled = new Map<number, bigint>();
  try {
    const result = scaleServings({
      fromServings: meal.recipeServings,
      toServings: meal.plannedServings,
      lines: meal.ingredients.map((ingredient, index) => ({
        id: `${index}`,
        quantity: ingredient.quantity,
      })),
    });
    for (const [index, line] of result.lines.entries()) {
      scaled.set(index, parseScaled(line.quantity, 'quantity'));
    }
  } catch (error: unknown) {
    if (error instanceof InvalidServingsScaleError) {
      throw new InvalidShoppingListGenerationError(error.message);
    }
    throw error;
  }
  return scaled;
}

function addOrMerge(lines: WorkingLine[], incoming: WorkingLine): void {
  for (const existing of lines) {
    if (!sameItem(existing, incoming)) {
      continue;
    }
    const converted = convertScaled(
      incoming.quantity,
      incoming.unit,
      existing.unit,
    );
    if (converted === null) {
      continue;
    }
    existing.quantity += converted;
    if (existing.category === null && incoming.category !== null) {
      existing.category = incoming.category;
    }
    return;
  }
  lines.push({ ...incoming });
}

function subtractPantry(
  lines: readonly WorkingLine[],
  pantry: readonly ShoppingGenerationPantryStock[],
): WorkingLine[] {
  const stock = pantry.map(readPantryStock);
  return lines.map((line) => {
    let available = 0n;
    for (const row of stock) {
      if (!sameItem(line, row)) {
        continue;
      }
      const converted = convertScaled(row.quantity, row.unit, line.unit);
      if (converted === null) {
        continue;
      }
      available += converted;
    }
    if (available <= 0n) {
      return line;
    }
    const left = line.quantity - available;
    return {
      ...line,
      quantity: left < 0n ? 0n : left,
    };
  });
}

function readPantryStock(stock: ShoppingGenerationPantryStock): WorkingLine {
  if (!isPantryStock(stock)) {
    throw new InvalidShoppingListGenerationError(
      'Each pantry row must include a name, quantity, and unit.',
    );
  }
  const name = stock.name.trim();
  if (name === '') {
    throw new InvalidShoppingListGenerationError('Pantry name is required.');
  }
  const unit = stock.unit.trim();
  if (unit === '') {
    throw new InvalidShoppingListGenerationError('Pantry unit is required.');
  }
  return {
    foodId: normalizeFoodId(stock.foodId),
    name,
    nameKey: shoppingGenerationNameKey(name),
    quantity: parseScaled(stock.quantity, 'pantry quantity'),
    unit,
    category: null,
  };
}

function sameItem(
  left: { foodId: string | null; nameKey: string },
  right: { foodId: string | null; nameKey: string },
): boolean {
  if (left.foodId !== null || right.foodId !== null) {
    return left.foodId !== null && left.foodId === right.foodId;
  }
  return left.nameKey === right.nameKey;
}

function convertScaled(
  quantity: bigint,
  from: string,
  to: string,
): bigint | null {
  if (from === to) {
    return quantity;
  }
  if (!isUnitId(from) || !isUnitId(to)) {
    return null;
  }
  try {
    const converted = convert(
      { amount: Number(formatScaled(quantity)), unit: from },
      to as UnitId,
    );
    return parseConverted(converted.amount);
  } catch (error: unknown) {
    if (error instanceof UnitError) {
      return null;
    }
    throw error;
  }
}

function parseConverted(amount: number): bigint {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new InvalidShoppingListGenerationError(
      'Converted quantity is not a non-negative finite number.',
    );
  }
  return parseScaled(amount.toFixed(FRACTION_DIGITS), 'converted quantity');
}

function parseScaled(value: string | number, label: string): bigint {
  const text = decimalText(value, label);
  if (text.startsWith('-')) {
    throw new InvalidShoppingListGenerationError(
      `${label} cannot be negative.`,
    );
  }
  if (!DECIMAL.test(text)) {
    throw new InvalidShoppingListGenerationError(
      `${label} must be a decimal with up to 12 digits and 12 decimal places.`,
    );
  }
  const [wholeRaw, fractionRaw] = text.split('.');
  const whole = wholeRaw ?? '0';
  const fraction = (fractionRaw ?? '').slice(0, FRACTION_DIGITS);
  const extra = (fractionRaw ?? '').slice(FRACTION_DIGITS);
  let scaled =
    BigInt(whole) * SCALE +
    BigInt(fraction.padEnd(FRACTION_DIGITS, '0') || '0');
  if (extra !== '' && extra[0] !== undefined && extra[0] >= '5') {
    scaled += 1n;
  }
  return scaled;
}

function formatScaled(value: bigint): string {
  if (value < 0n) {
    throw new InvalidShoppingListGenerationError(
      'Quantity cannot be negative.',
    );
  }
  const whole = value / SCALE;
  const fraction = (value % SCALE)
    .toString()
    .padStart(FRACTION_DIGITS, '0')
    .replace(/0+$/, '');
  return fraction === '' ? whole.toString() : `${whole.toString()}.${fraction}`;
}

function decimalText(value: string | number, label: string): string {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new InvalidShoppingListGenerationError(
        `${label} must be a finite number.`,
      );
    }
    if (Object.is(value, -0)) {
      return '0';
    }
    return value.toString();
  }
  return value.trim();
}

function assertIngredient(ingredient: ShoppingGenerationIngredient): void {
  if (!isIngredient(ingredient)) {
    throw new InvalidShoppingListGenerationError(
      'Each ingredient must include a name, quantity, and unit.',
    );
  }
  if (ingredient.name.trim() === '') {
    throw new InvalidShoppingListGenerationError(
      'Ingredient name is required.',
    );
  }
  if (ingredient.unit.trim() === '') {
    throw new InvalidShoppingListGenerationError(
      'Ingredient unit is required.',
    );
  }
}

function normalizeFoodId(foodId: string | null | undefined): string | null {
  if (foodId === undefined || foodId === null) {
    return null;
  }
  const trimmed = foodId.trim();
  return trimmed === '' ? null : trimmed;
}

function normalizeCategory(category: string | null | undefined): string | null {
  if (category === undefined || category === null) {
    return null;
  }
  const trimmed = category.trim();
  return trimmed === '' ? null : trimmed;
}

function isInput(value: GenerateShoppingListInput): boolean {
  return (
    typeof value === 'object' && value !== null && Array.isArray(value.meals)
  );
}

function isMeal(value: ShoppingGenerationMeal): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray(value.ingredients) &&
    (typeof value.recipeServings === 'string' ||
      typeof value.recipeServings === 'number') &&
    (typeof value.plannedServings === 'string' ||
      typeof value.plannedServings === 'number')
  );
}

function isIngredient(value: ShoppingGenerationIngredient): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.name === 'string' &&
    typeof value.unit === 'string' &&
    (typeof value.quantity === 'string' || typeof value.quantity === 'number')
  );
}

function isPantryStock(value: ShoppingGenerationPantryStock): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof value.name === 'string' &&
    typeof value.unit === 'string' &&
    (typeof value.quantity === 'string' || typeof value.quantity === 'number')
  );
}
