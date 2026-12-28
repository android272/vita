import {
  KitchenAmountError,
  formatIngredientAmountEdit,
  parseIngredientAmount,
  type RecipeExtraTimeInput,
  type RecipeHeadingInput,
  type RecipeIngredientInput,
  type RecipeResponse,
  type RecipeWriteInput,
} from '@vita/core';
import { isUnitId, listUnits } from '@vita/units';
import { RecipeAmountError, parseKitchenAmount } from './recipe-amount';

const TITLE_MAX = 200;
const DESCRIPTION_MAX = 8000;
const NAME_MAX = 200;
const NOTE_MAX = 500;
const STEP_MAX = 2000;
const HEADING_MAX = 200;
const EXTRA_TIME_NAME_MAX = 40;
const URL_MAX = 2000;
const TAG_MAX = 40;
const MAX_TAGS = 20;
export const MAX_INGREDIENTS = 100;
export const MAX_STEPS = 100;
export const MAX_EXTRA_TIMES = 20;
export const EXTRA_TIME_NAME_SUGGESTIONS = [
  'Marinate',
  'Chill',
  'Rise',
  'Rest',
  'Soak',
] as const;
/** A preselected unit on a new row does not by itself make the row filled. */
export const DEFAULT_INGREDIENT_UNIT = '';
const MINUTES_MAX = 10_080;
const FOOD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRAFT_VERSION = 1;
const ROW_KEY = /^[A-Za-z0-9_-]{1,40}$/;
const DRAFT_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;

export interface IngredientFormRow {
  key: string;
  quantity: string;
  unit: string;
  foodId: string | null;
  subRecipeId: string | null;
  /**
   * Display-only. `false` when the saved link could not be read.
   * Null when the line is not a sub-recipe.
   */
  subRecipeAvailable: boolean | null;
  name: string;
  note: string;
}

export interface StepFormRow {
  key: string;
  text: string;
}

export interface ExtraTimeFormRow {
  key: string;
  name: string;
  minutes: string;
}

export interface HeadingFormRow {
  kind: 'heading';
  key: string;
  name: string;
}

export type IngredientListRow = IngredientFormRow | HeadingFormRow;
export type StepListRow = StepFormRow | HeadingFormRow;

export type RecipeUnitChoice = '' | 'IMPERIAL' | 'METRIC';

export interface RecipeFormValues {
  title: string;
  description: string;
  prepMinutes: string;
  cookMinutes: string;
  extraTimes: ExtraTimeFormRow[];
  servings: string;
  sourceUrl: string;
  unitSystem: RecipeUnitChoice;
  tags: string;
  ingredients: IngredientListRow[];
  steps: StepListRow[];
  removePhoto: boolean;
}

export interface IngredientFieldErrors {
  quantity?: string;
  unit?: string;
  name?: string;
  note?: string;
}

export interface StepFieldErrors {
  text?: string;
}

export interface ExtraTimeFieldErrors {
  name?: string;
  minutes?: string;
}

export interface RecipeFormErrorMap {
  form?: string;
  title?: string;
  description?: string;
  prepMinutes?: string;
  cookMinutes?: string;
  extraTimesSection?: string;
  servings?: string;
  sourceUrl?: string;
  tags?: string;
  ingredientsSection?: string;
  stepsSection?: string;
  ingredients: { [key: string]: IngredientFieldErrors };
  steps: { [key: string]: StepFieldErrors };
  extraTimes: { [key: string]: ExtraTimeFieldErrors };
}

export type RecipeFormValidation =
  | { ok: true; input: RecipeWriteInput; values: RecipeFormValues }
  | { ok: false; errors: RecipeFormErrorMap };

export type RecipeDraftRead =
  | { status: 'empty' }
  | { status: 'restored'; values: RecipeFormValues }
  | { status: 'invalid'; message: string };

let rowSequence = 0;

export function recipeRowKey(prefix: 'ing' | 'step' | 'time'): string {
  rowSequence += 1;
  return `${prefix}-${rowSequence}`;
}

export function emptyRecipeErrors(): RecipeFormErrorMap {
  return { ingredients: {}, steps: {}, extraTimes: {} };
}

export function emptyRecipeForm(): RecipeFormValues {
  return withTrailingBlankRows({
    title: '',
    description: '',
    prepMinutes: '',
    cookMinutes: '',
    extraTimes: [blankExtraTime()],
    servings: '',
    sourceUrl: '',
    unitSystem: '',
    tags: '',
    ingredients: [blankIngredient()],
    steps: [blankStep()],
    removePhoto: false,
  });
}

export function recipeFormFromResponse(
  recipe: RecipeResponse,
): RecipeFormValues {
  const values: RecipeFormValues = {
    title: recipe.title,
    description: recipe.description ?? '',
    prepMinutes: recipe.prepMinutes === null ? '' : String(recipe.prepMinutes),
    cookMinutes: recipe.cookMinutes === null ? '' : String(recipe.cookMinutes),
    extraTimes: [...(recipe.extraTimes ?? [])]
      .sort((left, right) => left.position - right.position)
      .map((extraTime) => ({
        key: recipeRowKey('time'),
        name: extraTime.name,
        minutes: String(extraTime.minutes),
      })),
    servings: recipe.servings,
    sourceUrl: recipe.sourceUrl ?? '',
    unitSystem: recipe.unitSystem ?? '',
    tags: recipe.tags.join(', '),
    ingredients: interleaveHeadings(
      [...recipe.ingredients]
        .sort((left, right) => left.position - right.position)
        .map((ingredient) => ({
          key: recipeRowKey('ing'),
          quantity: formatIngredientAmountEdit(
            ingredient.quantityDisplay || ingredient.quantity,
          ),
          unit: ingredient.unit,
          foodId: ingredient.foodId,
          subRecipeId: ingredient.subRecipeId ?? null,
          subRecipeAvailable:
            (ingredient.subRecipeId ?? null) === null
              ? null
              : ingredient.subRecipe != null,
          name: ingredient.name,
          note: ingredient.note ?? '',
        })),
      recipe.ingredientHeadings ?? [],
      'ing',
    ),
    steps: interleaveHeadings(
      [...recipe.steps]
        .sort((left, right) => left.position - right.position)
        .map((step) => ({
          key: recipeRowKey('step'),
          text: step.text,
        })),
      recipe.stepHeadings ?? [],
      'step',
    ),
    removePhoto: false,
  };
  noteRecipeRowKeys(values);
  return withTrailingBlankRows(values);
}

export function blankIngredient(): IngredientFormRow {
  return {
    key: recipeRowKey('ing'),
    quantity: '',
    unit: DEFAULT_INGREDIENT_UNIT,
    foodId: null,
    subRecipeId: null,
    subRecipeAvailable: null,
    name: '',
    note: '',
  };
}

export function blankStep(): StepFormRow {
  return { key: recipeRowKey('step'), text: '' };
}

export function blankExtraTime(): ExtraTimeFormRow {
  return { key: recipeRowKey('time'), name: '', minutes: '' };
}

export function blankHeading(prefix: 'ing' | 'step'): HeadingFormRow {
  return { kind: 'heading', key: recipeRowKey(prefix), name: '' };
}

export function isHeadingRow(
  row: IngredientListRow | StepListRow,
): row is HeadingFormRow {
  return 'kind' in row && row.kind === 'heading';
}

export function headingIsBlank(row: HeadingFormRow): boolean {
  return row.name.trim() === '';
}

export function ingredientIsBlank(row: IngredientFormRow): boolean {
  return (
    row.quantity.trim() === '' &&
    ingredientUnitIsBlank(row.unit) &&
    row.name.trim() === '' &&
    row.note.trim() === '' &&
    row.foodId === null &&
    row.subRecipeId === null
  );
}

export function stepIsBlank(row: StepFormRow): boolean {
  return row.text.trim() === '';
}

export function extraTimeIsBlank(row: ExtraTimeFormRow): boolean {
  return row.name.trim() === '' && row.minutes.trim() === '';
}

export function withTrailingBlankRows(
  values: RecipeFormValues,
): RecipeFormValues {
  return {
    ...values,
    ingredients: ensureTrailingBlankRow(
      values.ingredients,
      ingredientListRowIsBlank,
      blankIngredient,
      MAX_INGREDIENTS,
    ),
    steps: ensureTrailingBlankRow(
      values.steps,
      stepListRowIsBlank,
      blankStep,
      MAX_STEPS,
    ),
    extraTimes: ensureTrailingBlankRow(
      values.extraTimes ?? [blankExtraTime()],
      extraTimeIsBlank,
      blankExtraTime,
      MAX_EXTRA_TIMES,
    ),
  };
}

export function isTrailingBlankIngredient(
  rows: readonly IngredientListRow[],
  index: number,
): boolean {
  const row = rows[index];
  return (
    row !== undefined &&
    index === rows.length - 1 &&
    !isHeadingRow(row) &&
    ingredientIsBlank(row)
  );
}

export function isTrailingBlankStep(
  rows: readonly StepListRow[],
  index: number,
): boolean {
  const row = rows[index];
  return (
    row !== undefined &&
    index === rows.length - 1 &&
    !isHeadingRow(row) &&
    stepIsBlank(row)
  );
}

export function isTrailingBlankExtraTime(
  rows: readonly ExtraTimeFormRow[],
  index: number,
): boolean {
  const row = rows[index];
  return (
    row !== undefined && index === rows.length - 1 && extraTimeIsBlank(row)
  );
}

export function insertHeadingBeforeTrailing<T>(
  rows: readonly T[],
  heading: HeadingFormRow,
  isTrailingBlank: (rows: readonly T[], index: number) => boolean,
): Array<T | HeadingFormRow> {
  const next: Array<T | HeadingFormRow> = [...rows];
  if (next.length > 0 && isTrailingBlank(rows, next.length - 1)) {
    next.splice(next.length - 1, 0, heading);
    return next;
  }
  next.push(heading);
  return next;
}

export function ingredientOrdinal(
  rows: readonly IngredientListRow[],
  index: number,
): number {
  return rows.slice(0, index + 1).filter((row) => !isHeadingRow(row)).length;
}

export function stepOrdinal(
  rows: readonly StepListRow[],
  index: number,
): number {
  return rows.slice(0, index + 1).filter((row) => !isHeadingRow(row)).length;
}

export function headingOrdinal(
  rows: readonly (IngredientListRow | StepListRow)[],
  index: number,
): number {
  return rows.slice(0, index + 1).filter((row) => isHeadingRow(row)).length;
}

export function moveRecipeRow<T>(
  rows: readonly T[],
  index: number,
  direction: -1 | 1,
): T[] {
  const next = index + direction;
  if (index < 0 || index >= rows.length || next < 0 || next >= rows.length) {
    return [...rows];
  }
  const copy = [...rows];
  const current = copy[index];
  const swap = copy[next];
  if (current === undefined || swap === undefined) {
    return copy;
  }
  copy[index] = swap;
  copy[next] = current;
  return copy;
}

export function recipeUnitOptions(): { value: string; label: string }[] {
  return listUnits().map((unit) => ({
    value: unit.id,
    label:
      unit.symbol === unit.singular
        ? unit.singular
        : `${unit.singular} (${unit.symbol})`,
  }));
}

const SUB_RECIPE_UNITS = [
  { value: 'batch', label: 'batch' },
  { value: 'serving', label: 'serving' },
] as const;

export function isSubRecipeUnit(unit: string): boolean {
  const key = unit.trim().toLowerCase();
  return (
    key === 'batch' ||
    key === 'batches' ||
    key === 'serving' ||
    key === 'servings'
  );
}

export function canonicalSubRecipeUnit(
  unit: string,
): 'batch' | 'serving' | null {
  const key = unit.trim().toLowerCase();
  if (key === 'batch' || key === 'batches') {
    return 'batch';
  }
  if (key === 'serving' || key === 'servings') {
    return 'serving';
  }
  return null;
}

export function unitOptionsFor(
  unit: string,
  subRecipe = false,
): { value: string; label: string }[] {
  if (subRecipe) {
    const options: { value: string; label: string }[] = [...SUB_RECIPE_UNITS];
    if (
      unit !== '' &&
      canonicalSubRecipeUnit(unit) === null &&
      !options.some((option) => option.value === unit)
    ) {
      options.push({ value: unit, label: `${unit} (not a supported unit)` });
    }
    return options;
  }
  const options = recipeUnitOptions();
  if (unit !== '' && !options.some((option) => option.value === unit)) {
    options.push({ value: unit, label: `${unit} (not a supported unit)` });
  }
  return options;
}

export function applyIngredientChoice(
  row: IngredientFormRow,
  next: {
    name: string;
    foodId: string | null;
    subRecipeId: string | null;
  },
): IngredientFormRow {
  let unit = row.unit;
  if (next.subRecipeId !== null) {
    unit = canonicalSubRecipeUnit(row.unit) ?? 'batch';
  } else if (isSubRecipeUnit(row.unit)) {
    unit = DEFAULT_INGREDIENT_UNIT;
  }
  return {
    ...row,
    name: next.name,
    foodId: next.foodId,
    subRecipeId: next.subRecipeId,
    subRecipeAvailable: next.subRecipeId === null ? null : true,
    unit,
  };
}

export function recipeFormsEqual(
  left: RecipeFormValues,
  right: RecipeFormValues,
): boolean {
  return (
    left.title === right.title &&
    left.description === right.description &&
    left.prepMinutes === right.prepMinutes &&
    left.cookMinutes === right.cookMinutes &&
    sameExtraTimes(left.extraTimes, right.extraTimes) &&
    left.servings === right.servings &&
    left.sourceUrl === right.sourceUrl &&
    left.unitSystem === right.unitSystem &&
    left.tags === right.tags &&
    left.removePhoto === right.removePhoto &&
    sameIngredients(left.ingredients, right.ingredients) &&
    sameSteps(left.steps, right.steps)
  );
}

export function validateRecipeForm(
  values: RecipeFormValues,
): RecipeFormValidation {
  const errors = emptyRecipeErrors();
  const title = flattenText(values.title);
  if (title === '') {
    errors.title = 'Title is required.';
  } else if (title.length > TITLE_MAX) {
    errors.title = `Title must be ${TITLE_MAX} characters or fewer.`;
  } else {
    assign(errors, 'title', controlMessage(title, 'Title'));
  }

  const description = flattenText(values.description);
  if (description.length > DESCRIPTION_MAX) {
    errors.description = `Description must be ${DESCRIPTION_MAX} characters or fewer.`;
  } else {
    assign(errors, 'description', controlMessage(description, 'Description'));
  }

  const prep = readMinutes(values.prepMinutes, 'Prep time');
  if (typeof prep === 'string') {
    errors.prepMinutes = prep;
  }
  const cook = readMinutes(values.cookMinutes, 'Cook time');
  if (typeof cook === 'string') {
    errors.cookMinutes = cook;
  }

  const extraTimeValues = values.extraTimes ?? [];
  const filledExtraTimeCount = extraTimeValues.filter(
    (row) => !extraTimeIsBlank(row),
  ).length;
  if (filledExtraTimeCount > MAX_EXTRA_TIMES) {
    errors.extraTimesSection = `A recipe can have at most ${MAX_EXTRA_TIMES} extra times.`;
  }
  const extraTimes: RecipeExtraTimeInput[] = [];
  const extraTimeRows: ExtraTimeFormRow[] = [];
  for (const row of extraTimeValues) {
    if (extraTimeIsBlank(row)) {
      extraTimeRows.push(row);
      continue;
    }
    const fieldErrors: ExtraTimeFieldErrors = {};
    const name = flattenText(row.name);
    if (name === '') {
      fieldErrors.name = 'Name is required.';
    } else if (name.length > EXTRA_TIME_NAME_MAX) {
      fieldErrors.name = `Name must be ${EXTRA_TIME_NAME_MAX} characters or fewer.`;
    } else {
      const control = controlMessage(name, 'Name');
      if (control !== undefined) {
        fieldErrors.name = control;
      }
    }
    const minutes = readMinutes(row.minutes, 'Duration');
    if (row.minutes.trim() === '') {
      fieldErrors.minutes = 'Duration is required.';
    } else if (typeof minutes === 'string') {
      fieldErrors.minutes = minutes;
    }
    if (Object.keys(fieldErrors).length > 0) {
      errors.extraTimes[row.key] = fieldErrors;
    } else if (typeof minutes === 'number') {
      extraTimes.push({ name, minutes });
    }
    extraTimeRows.push({ ...row, name, minutes: row.minutes.trim() });
  }

  let servings = '';
  if (values.servings.trim() === '') {
    errors.servings = 'Servings is required.';
  } else {
    try {
      servings = parseKitchenAmount(values.servings, 'Servings');
    } catch (error: unknown) {
      errors.servings = amountMessage(error, 'Servings');
    }
  }

  const source = readSource(values.sourceUrl);
  if (!source.ok) {
    errors.sourceUrl = source.message;
  }

  const tags = readTags(values.tags);
  if (!Array.isArray(tags)) {
    errors.tags = tags;
  }

  const filledIngredientCount = values.ingredients.filter(
    (row) => !isHeadingRow(row) && !ingredientIsBlank(row),
  ).length;
  if (filledIngredientCount > MAX_INGREDIENTS) {
    errors.ingredientsSection = `A recipe can have at most ${MAX_INGREDIENTS} ingredients.`;
  }
  const filledStepCount = values.steps.filter(
    (row) => !isHeadingRow(row) && !stepIsBlank(row),
  ).length;
  if (filledStepCount > MAX_STEPS) {
    errors.stepsSection = `A recipe can have at most ${MAX_STEPS} steps.`;
  }

  const ingredients: RecipeIngredientInput[] = [];
  const ingredientHeadings: RecipeHeadingInput[] = [];
  const ingredientRows: IngredientListRow[] = [];
  for (const row of values.ingredients) {
    if (isHeadingRow(row)) {
      const name = flattenText(row.name);
      if (name === '') {
        ingredientRows.push({ ...row, name });
        continue;
      }
      const fieldErrors: IngredientFieldErrors = {};
      if (name.length > HEADING_MAX) {
        fieldErrors.name = `Group name must be ${HEADING_MAX} characters or fewer.`;
      } else {
        const control = controlMessage(name, 'Group name');
        if (control !== undefined) {
          fieldErrors.name = control;
        }
      }
      if (Object.keys(fieldErrors).length > 0) {
        errors.ingredients[row.key] = fieldErrors;
      } else {
        ingredientHeadings.push({
          name,
          beforeIndex: ingredients.length,
        });
      }
      ingredientRows.push({ ...row, name });
      continue;
    }
    if (ingredientIsBlank(row)) {
      continue;
    }
    const fieldErrors: IngredientFieldErrors = {};
    let quantity = '';
    if (row.quantity.trim() === '') {
      fieldErrors.quantity = 'Quantity is required.';
    } else {
      try {
        quantity = parseIngredientAmount(row.quantity, 'Quantity').display;
      } catch (error: unknown) {
        fieldErrors.quantity = amountMessage(error, 'Quantity');
      }
    }
    let unit = '';
    if (row.unit.trim() === '') {
      fieldErrors.unit = 'Choose a unit.';
    } else if (row.subRecipeId !== null) {
      if (!isSubRecipeUnit(row.unit)) {
        fieldErrors.unit = 'Choose batch or serving.';
      } else {
        unit = row.unit.trim().toLowerCase().startsWith('batch')
          ? 'batch'
          : 'serving';
      }
    } else if (!isUnitId(row.unit)) {
      fieldErrors.unit = 'Choose a unit from the list.';
    } else {
      unit = row.unit;
    }
    const name = flattenText(row.name);
    if (row.foodId !== null && row.subRecipeId !== null) {
      fieldErrors.name =
        'An ingredient cannot link both a food and a sub-recipe.';
    } else if (row.foodId !== null && !FOOD_ID.test(row.foodId)) {
      fieldErrors.name =
        'Choose a food from the search results, or clear the catalog link.';
    } else if (row.subRecipeId !== null && !FOOD_ID.test(row.subRecipeId)) {
      fieldErrors.name =
        'Choose a recipe from the search results, or clear the recipe link.';
    } else if (name === '') {
      fieldErrors.name = 'Name is required.';
    } else if (name.length > NAME_MAX) {
      fieldErrors.name = `Name must be ${NAME_MAX} characters or fewer.`;
    } else {
      const control = controlMessage(name, 'Name');
      if (control !== undefined) {
        fieldErrors.name = control;
      }
    }
    const note = flattenText(row.note);
    if (note.length > NOTE_MAX) {
      fieldErrors.note = `Note must be ${NOTE_MAX} characters or fewer.`;
    } else {
      const control = controlMessage(note, 'Note');
      if (control !== undefined) {
        fieldErrors.note = control;
      }
    }
    if (Object.keys(fieldErrors).length > 0) {
      errors.ingredients[row.key] = fieldErrors;
    }
    ingredientRows.push({
      ...row,
      quantity,
      unit,
      name,
      note,
    });
    if (
      quantity !== '' &&
      unit !== '' &&
      name !== '' &&
      fieldErrors.note === undefined &&
      fieldErrors.name === undefined
    ) {
      ingredients.push({
        quantity,
        unit,
        foodId: row.foodId === null ? null : row.foodId.toLowerCase(),
        subRecipeId:
          row.subRecipeId === null ? null : row.subRecipeId.toLowerCase(),
        name,
        note: note === '' ? null : note,
      });
    }
  }

  const steps: { text: string }[] = [];
  const stepHeadings: RecipeHeadingInput[] = [];
  const stepRows: StepListRow[] = [];
  for (const row of values.steps) {
    if (isHeadingRow(row)) {
      const name = flattenText(row.name);
      if (name === '') {
        stepRows.push({ ...row, name });
        continue;
      }
      const fieldErrors: StepFieldErrors = {};
      if (name.length > HEADING_MAX) {
        fieldErrors.text = `Group name must be ${HEADING_MAX} characters or fewer.`;
      } else {
        const control = controlMessage(name, 'Group name');
        if (control !== undefined) {
          fieldErrors.text = control;
        }
      }
      if (fieldErrors.text !== undefined) {
        errors.steps[row.key] = fieldErrors;
      } else {
        stepHeadings.push({
          name,
          beforeIndex: steps.length,
        });
      }
      stepRows.push({ ...row, name });
      continue;
    }
    const text = flattenText(row.text);
    if (text === '' && controlMessage(row.text, 'Step') === undefined) {
      continue;
    }
    const fieldErrors: StepFieldErrors = {};
    if (text === '') {
      fieldErrors.text = 'Step text is required.';
    } else if (text.length > STEP_MAX) {
      fieldErrors.text = `Step text must be ${STEP_MAX} characters or fewer.`;
    } else {
      const control = controlMessage(text, 'Step text');
      if (control !== undefined) {
        fieldErrors.text = control;
      }
    }
    if (fieldErrors.text !== undefined) {
      errors.steps[row.key] = fieldErrors;
    } else {
      steps.push({ text });
    }
    stepRows.push({ ...row, text });
  }

  if (
    hasFieldErrors(errors) ||
    !source.ok ||
    !Array.isArray(tags) ||
    typeof prep === 'string' ||
    typeof cook === 'string'
  ) {
    errors.form = errors.form ?? 'Fix the fields marked below.';
    return { ok: false, errors };
  }

  const input: RecipeWriteInput = {
    title,
    description: description === '' ? null : description,
    prepMinutes: prep,
    cookMinutes: cook,
    extraTimes,
    servings,
    sourceUrl: source.value,
    unitSystem: values.unitSystem === '' ? null : values.unitSystem,
    tags,
    ingredients,
    steps,
    ingredientHeadings,
    stepHeadings,
  };
  return {
    ok: true,
    input,
    values: {
      ...values,
      title,
      description,
      prepMinutes: input.prepMinutes === null ? '' : String(input.prepMinutes),
      cookMinutes: input.cookMinutes === null ? '' : String(input.cookMinutes),
      extraTimes:
        extraTimeRows.length === 0 ? [blankExtraTime()] : extraTimeRows,
      servings,
      sourceUrl: input.sourceUrl ?? '',
      tags: input.tags.join(', '),
      ingredients:
        ingredientRows.length === 0 ? [blankIngredient()] : ingredientRows,
      steps: stepRows.length === 0 ? [blankStep()] : stepRows,
    },
  };
}

export function firstInvalidFieldId(
  errors: RecipeFormErrorMap,
  values: RecipeFormValues,
): string | null {
  if (errors.title !== undefined) {
    return 'recipe-title';
  }
  if (errors.description !== undefined) {
    return 'recipe-description';
  }
  if (errors.prepMinutes !== undefined) {
    return 'recipe-prep';
  }
  if (errors.cookMinutes !== undefined) {
    return 'recipe-cook';
  }
  for (const row of values.extraTimes ?? []) {
    const field = errors.extraTimes[row.key];
    if (field?.name !== undefined) {
      return extraTimeFieldId(row.key, 'name');
    }
    if (field?.minutes !== undefined) {
      return extraTimeFieldId(row.key, 'minutes');
    }
  }
  if (errors.servings !== undefined) {
    return 'recipe-servings';
  }
  if (errors.sourceUrl !== undefined) {
    return 'recipe-source';
  }
  if (errors.tags !== undefined) {
    return 'recipe-tags';
  }
  for (const row of values.ingredients) {
    const field = errors.ingredients[row.key];
    if (isHeadingRow(row)) {
      if (field?.name !== undefined) {
        return headingFieldId(row.key);
      }
      continue;
    }
    if (field?.quantity !== undefined) {
      return ingredientFieldId(row.key, 'quantity');
    }
    if (field?.unit !== undefined) {
      return ingredientFieldId(row.key, 'unit');
    }
    if (field?.name !== undefined) {
      return ingredientFieldId(row.key, 'name');
    }
    if (field?.note !== undefined) {
      return ingredientFieldId(row.key, 'note');
    }
  }
  for (const row of values.steps) {
    if (errors.steps[row.key]?.text !== undefined) {
      return isHeadingRow(row) ? headingFieldId(row.key) : stepFieldId(row.key);
    }
  }
  return null;
}

export function ingredientFieldId(
  key: string,
  field: 'quantity' | 'unit' | 'name' | 'note',
): string {
  return `ingredient-${key}-${field}`;
}

export function stepFieldId(key: string): string {
  return `step-${key}`;
}

export function headingFieldId(key: string): string {
  return `heading-${key}`;
}

export function extraTimeFieldId(
  key: string,
  field: 'name' | 'minutes',
): string {
  return `extra-time-${key}-${field}`;
}

export function isRecipeDraftId(value: string): boolean {
  return DRAFT_ID.test(value);
}

export function serializeRecipeDraft(values: RecipeFormValues): string {
  return JSON.stringify({ version: DRAFT_VERSION, values });
}

export function readRecipeDraft(raw: string | null): RecipeDraftRead {
  if (raw === null || raw.trim() === '') {
    return { status: 'empty' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      status: 'invalid',
      message: 'The saved draft could not be read.',
    };
  }
  if (!isRecord(parsed) || parsed.version !== DRAFT_VERSION) {
    return {
      status: 'invalid',
      message: 'The saved draft could not be read.',
    };
  }
  const values = parsed.values;
  if (!isFormValues(values)) {
    return {
      status: 'invalid',
      message: 'The saved draft could not be read.',
    };
  }
  const restored = normalizeDraftRows(values);
  noteRecipeRowKeys(restored);
  return { status: 'restored', values: withTrailingBlankRows(restored) };
}

function normalizeDraftRows(values: RecipeFormValues): RecipeFormValues {
  return {
    ...values,
    extraTimes: values.extraTimes ?? [],
    ingredients: values.ingredients.map((row) =>
      isHeadingRow(row)
        ? row
        : {
            ...row,
            subRecipeId: row.subRecipeId ?? null,
            subRecipeAvailable:
              row.subRecipeAvailable === undefined
                ? null
                : row.subRecipeAvailable,
          },
    ),
  };
}

function ingredientListRowIsBlank(row: IngredientListRow): boolean {
  return !isHeadingRow(row) && ingredientIsBlank(row);
}

function stepListRowIsBlank(row: StepListRow): boolean {
  return !isHeadingRow(row) && stepIsBlank(row);
}

function interleaveHeadings<T>(
  rows: readonly T[],
  headings: readonly { beforeIndex: number; position: number; name: string }[],
  prefix: 'ing' | 'step',
): Array<T | HeadingFormRow> {
  const ordered = [...headings].sort((left, right) => {
    if (left.beforeIndex !== right.beforeIndex) {
      return left.beforeIndex - right.beforeIndex;
    }
    return left.position - right.position;
  });
  const next: Array<T | HeadingFormRow> = [];
  let headingIndex = 0;
  for (let index = 0; index <= rows.length; index += 1) {
    while (
      headingIndex < ordered.length &&
      ordered[headingIndex] !== undefined &&
      ordered[headingIndex]!.beforeIndex === index
    ) {
      const heading = ordered[headingIndex]!;
      next.push({
        kind: 'heading',
        key: recipeRowKey(prefix),
        name: heading.name,
      });
      headingIndex += 1;
    }
    const row = rows[index];
    if (row !== undefined) {
      next.push(row);
    }
  }
  while (headingIndex < ordered.length) {
    const heading = ordered[headingIndex]!;
    next.push({
      kind: 'heading',
      key: recipeRowKey(prefix),
      name: heading.name,
    });
    headingIndex += 1;
  }
  return next;
}

function ingredientUnitIsBlank(unit: string): boolean {
  const trimmed = unit.trim();
  return trimmed === '' || trimmed === DEFAULT_INGREDIENT_UNIT;
}

function ensureTrailingBlankRow<T>(
  rows: readonly T[],
  isBlank: (row: T) => boolean,
  makeBlank: () => T,
  maxFilled: number,
): T[] {
  const next = [...rows];
  while (next.length > 1) {
    const last = next[next.length - 1];
    const previous = next[next.length - 2];
    if (
      last !== undefined &&
      previous !== undefined &&
      isBlank(last) &&
      isBlank(previous)
    ) {
      next.pop();
    } else {
      break;
    }
  }
  if (next.length === 0) {
    return [makeBlank()];
  }
  const last = next[next.length - 1];
  const filledCount = next.filter((row) => !isBlank(row)).length;
  if (last !== undefined && !isBlank(last) && filledCount < maxFilled) {
    next.push(makeBlank());
  }
  return next;
}

function noteRecipeRowKeys(values: RecipeFormValues): void {
  for (const row of [
    ...values.ingredients,
    ...values.steps,
    ...(values.extraTimes ?? []),
  ]) {
    const match = /-(\d+)$/.exec(row.key);
    const number = match?.[1] === undefined ? 0 : Number(match[1]);
    if (number > rowSequence) {
      rowSequence = number;
    }
  }
}

function isFormValues(value: unknown): value is RecipeFormValues {
  if (!isRecord(value)) {
    return false;
  }
  if (
    typeof value.title !== 'string' ||
    typeof value.description !== 'string' ||
    typeof value.prepMinutes !== 'string' ||
    typeof value.cookMinutes !== 'string' ||
    typeof value.servings !== 'string' ||
    typeof value.sourceUrl !== 'string' ||
    typeof value.tags !== 'string' ||
    typeof value.removePhoto !== 'boolean' ||
    (value.unitSystem !== '' &&
      value.unitSystem !== 'IMPERIAL' &&
      value.unitSystem !== 'METRIC') ||
    !Array.isArray(value.ingredients) ||
    !Array.isArray(value.steps) ||
    (value.extraTimes !== undefined && !Array.isArray(value.extraTimes))
  ) {
    return false;
  }
  return (
    value.ingredients.every(isIngredientListRow) &&
    value.steps.every(isStepListRow) &&
    (value.extraTimes === undefined || value.extraTimes.every(isExtraTimeRow))
  );
}

function isHeadingFormRow(value: unknown): value is HeadingFormRow {
  if (!isRecord(value)) {
    return false;
  }
  return (
    value.kind === 'heading' &&
    typeof value.key === 'string' &&
    ROW_KEY.test(value.key) &&
    typeof value.name === 'string'
  );
}

function isIngredientListRow(value: unknown): value is IngredientListRow {
  return isHeadingFormRow(value) || isIngredientRow(value);
}

function isStepListRow(value: unknown): value is StepListRow {
  return isHeadingFormRow(value) || isStepRow(value);
}

function isIngredientRow(value: unknown): value is IngredientFormRow {
  if (!isRecord(value) || value.kind === 'heading') {
    return false;
  }
  return (
    typeof value.key === 'string' &&
    ROW_KEY.test(value.key) &&
    typeof value.quantity === 'string' &&
    typeof value.unit === 'string' &&
    (value.foodId === null || typeof value.foodId === 'string') &&
    (value.subRecipeId === undefined ||
      value.subRecipeId === null ||
      typeof value.subRecipeId === 'string') &&
    (value.subRecipeAvailable === undefined ||
      value.subRecipeAvailable === null ||
      typeof value.subRecipeAvailable === 'boolean') &&
    typeof value.name === 'string' &&
    typeof value.note === 'string'
  );
}

function isStepRow(value: unknown): value is StepFormRow {
  if (!isRecord(value) || value.kind === 'heading') {
    return false;
  }
  return (
    typeof value.key === 'string' &&
    ROW_KEY.test(value.key) &&
    typeof value.text === 'string'
  );
}

function isExtraTimeRow(value: unknown): value is ExtraTimeFormRow {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.key === 'string' &&
    ROW_KEY.test(value.key) &&
    typeof value.name === 'string' &&
    typeof value.minutes === 'string'
  );
}

function sameIngredients(
  left: readonly IngredientListRow[],
  right: readonly IngredientListRow[],
): boolean {
  const a = comparableIngredientRows(left);
  const b = comparableIngredientRows(right);
  if (a.length !== b.length) {
    return false;
  }
  return a.every((row, index) => {
    const other = b[index];
    if (other === undefined) {
      return false;
    }
    if (isHeadingRow(row) || isHeadingRow(other)) {
      return (
        isHeadingRow(row) &&
        isHeadingRow(other) &&
        row.name.trim() === other.name.trim()
      );
    }
    return (
      row.quantity === other.quantity &&
      row.unit === other.unit &&
      row.foodId === other.foodId &&
      row.subRecipeId === other.subRecipeId &&
      row.name === other.name &&
      row.note === other.note
    );
  });
}

function sameSteps(
  left: readonly StepListRow[],
  right: readonly StepListRow[],
): boolean {
  const a = comparableStepRows(left);
  const b = comparableStepRows(right);
  if (a.length !== b.length) {
    return false;
  }
  return a.every((row, index) => {
    const other = b[index];
    if (other === undefined) {
      return false;
    }
    if (isHeadingRow(row) || isHeadingRow(other)) {
      return (
        isHeadingRow(row) &&
        isHeadingRow(other) &&
        row.name.trim() === other.name.trim()
      );
    }
    return row.text === other.text;
  });
}

function comparableIngredientRows(
  rows: readonly IngredientListRow[],
): IngredientListRow[] {
  return rows.filter((row) =>
    isHeadingRow(row) ? row.name.trim() !== '' : !ingredientIsBlank(row),
  );
}

function comparableStepRows(rows: readonly StepListRow[]): StepListRow[] {
  return rows.filter((row) =>
    isHeadingRow(row) ? row.name.trim() !== '' : row.text.trim() !== '',
  );
}

function sameExtraTimes(
  left: readonly ExtraTimeFormRow[],
  right: readonly ExtraTimeFormRow[],
): boolean {
  const a = left.filter((row) => !extraTimeIsBlank(row));
  const b = right.filter((row) => !extraTimeIsBlank(row));
  if (a.length !== b.length) {
    return false;
  }
  return a.every((row, index) => {
    const other = b[index];
    return (
      other !== undefined &&
      row.name === other.name &&
      row.minutes === other.minutes
    );
  });
}

function readMinutes(value: string, label: string): number | null | string {
  const trimmed = value.trim();
  if (trimmed === '') {
    return null;
  }
  if (!/^(0|[1-9]\d*)$/.test(trimmed)) {
    return `${label} must be a whole number of minutes or blank.`;
  }
  const minutes = Number(trimmed);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MINUTES_MAX) {
    return `${label} must be a whole number of minutes from 0 to ${MINUTES_MAX}.`;
  }
  return minutes;
}

function readSource(
  value: string,
): { ok: true; value: string | null } | { ok: false; message: string } {
  const trimmed = value.trim();
  if (trimmed === '') {
    return { ok: true, value: null };
  }
  if (trimmed.length > URL_MAX) {
    return {
      ok: false,
      message: `Source URL must be ${URL_MAX} characters or fewer.`,
    };
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return {
      ok: false,
      message: 'Source URL cannot contain control characters.',
    };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return { ok: false, message: 'Source URL must be an http or https URL.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { ok: false, message: 'Source URL must be an http or https URL.' };
  }
  return { ok: true, value: trimmed };
}

function readTags(value: string): string[] | string {
  const tags = value
    .split(',')
    .map((tag) => flattenText(tag))
    .filter((tag) => tag !== '');
  if (tags.length > MAX_TAGS) {
    return `A recipe can have at most ${MAX_TAGS} tags.`;
  }
  const seen = new Set<string>();
  for (const tag of tags) {
    if (tag.length > TAG_MAX) {
      return `Tag must be ${TAG_MAX} characters or fewer.`;
    }
    const control = controlMessage(tag, 'Tag');
    if (control !== undefined) {
      return control;
    }
    const key = tag.toLowerCase();
    if (seen.has(key)) {
      return `Tag "${tag}" is duplicated.`;
    }
    seen.add(key);
  }
  return tags;
}

function flattenText(value: string): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/ {2,}/g, ' ')
    .trim();
}

function controlMessage(value: string, label: string): string | undefined {
  if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
    return `${label} cannot contain control characters.`;
  }
  return undefined;
}

function amountMessage(error: unknown, label: string): string {
  if (
    error instanceof RecipeAmountError ||
    error instanceof KitchenAmountError
  ) {
    return error.message;
  }
  return `${label} must be a number, decimal, or fraction such as 1 1/2.`;
}

function assign(
  errors: RecipeFormErrorMap,
  key: 'title' | 'description',
  message: string | undefined,
): void {
  if (message !== undefined) {
    errors[key] = message;
  }
}

function hasFieldErrors(errors: RecipeFormErrorMap): boolean {
  return (
    errors.title !== undefined ||
    errors.description !== undefined ||
    errors.prepMinutes !== undefined ||
    errors.cookMinutes !== undefined ||
    errors.extraTimesSection !== undefined ||
    errors.servings !== undefined ||
    errors.sourceUrl !== undefined ||
    errors.tags !== undefined ||
    errors.ingredientsSection !== undefined ||
    errors.stepsSection !== undefined ||
    errors.form !== undefined ||
    Object.keys(errors.ingredients).length > 0 ||
    Object.keys(errors.steps).length > 0 ||
    Object.keys(errors.extraTimes).length > 0
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
