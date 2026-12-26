import {
  UnitError,
  convert,
  density,
  getUnit,
  isMassUnit,
  isUnitId,
  isVolumeUnit,
  listUnits,
  quantity,
  type CountUnitId,
  type MassUnitId,
  type UnitId,
  type VolumeUnitId,
} from '@vita/units';

type NutrientDisplayTier = 'core' | 'vitamin_mineral' | 'detailed';

/**
 * Pure recipe nutrition totals.
 *
 * The function does not read a database, the filesystem, or the network.
 * Mass converts to grams with `@vita/units`. Volume converts with a matching
 * `FoodPortion` (passed to `@vita/units` as a density) or an explicit
 * grams-per-milliliter density. Counts and portion names use the matching
 * portion's gram weight. Vita does not assume a density.
 *
 * An ingredient or nutrient that cannot be calculated is listed in `issues`
 * and left out of the totals. The result status is `partial` in that case.
 */

export const NUTRITION_CALCULATION_STATUSES = ['complete', 'partial'] as const;

export type NutritionCalculationStatus =
  (typeof NUTRITION_CALCULATION_STATUSES)[number];

export const NUTRITION_INGREDIENT_STATUSES = [
  'calculated',
  'partial',
  'uncalculated',
] as const;

export type NutritionIngredientStatus =
  (typeof NUTRITION_INGREDIENT_STATUSES)[number];

export const NUTRITION_ISSUE_CODES = [
  'MISSING_FOOD',
  'DUPLICATE_FOOD',
  'INVALID_INGREDIENT',
  'DUPLICATE_INGREDIENT_ID',
  'INVALID_QUANTITY',
  'UNKNOWN_UNIT',
  'INCOMPATIBLE_UNIT',
  'MISSING_VOLUME_CONVERSION',
  'AMBIGUOUS_PORTION',
  'UNKNOWN_PORTION',
  'INVALID_PORTION',
  'INVALID_DENSITY',
  'MISSING_NUTRIENTS',
  'MISSING_NUTRIENT',
  'INVALID_NUTRIENT',
  'DUPLICATE_NUTRIENT',
  'NUTRIENT_UNIT_MISMATCH',
  'INVALID_SERVINGS',
] as const;

export type NutritionIssueCode = (typeof NUTRITION_ISSUE_CODES)[number];

/** One nutrient amount per 100 g. `amountPer100g` is a decimal string or a number. */
export interface NutritionNutrientInput {
  readonly code: string;
  readonly name: string;
  readonly unit: string;
  readonly amountPer100g: string | number;
  readonly displayTier?: NutrientDisplayTier;
}

/**
 * A measured portion. `gramWeight` is grams.
 * `volumeAmount` and `volumeUnit` are both set or both omitted.
 * `volumeUnit` is a volume unit id or alias from `@vita/units`.
 */
export interface NutritionPortionInput {
  readonly id?: string;
  readonly description: string;
  readonly gramWeight: string | number;
  readonly volumeAmount?: string | number | null;
  readonly volumeUnit?: string | null;
}

/**
 * Food data the calculator needs. A `FoodRecord` satisfies this type.
 * `densityGramsPerMilliliter` is optional and is used only when no portion
 * matches a volume quantity. It is grams per milliliter, never assumed.
 */
export interface NutritionFoodInput {
  readonly id: string;
  readonly name?: string;
  readonly nutrients: readonly NutritionNutrientInput[];
  readonly portions?: readonly NutritionPortionInput[];
  readonly densityGramsPerMilliliter?: string | number | null;
}

/**
 * One recipe line. `unit` is a mass, volume, or count unit from `@vita/units`
 * (ids or aliases), or a `FoodPortion` id or description.
 */
export interface NutritionIngredientInput {
  readonly id: string;
  readonly foodId: string;
  readonly quantity: string | number;
  readonly unit: string;
  /** Readable ingredient name for warning strings. Falls back to the food name. */
  readonly name?: string;
}

export interface NutritionCalculationInput {
  readonly foods: readonly NutritionFoodInput[];
  readonly ingredients: readonly NutritionIngredientInput[];
  readonly servings: string | number;
}

export interface NutritionCalculationIssue {
  readonly code: NutritionIssueCode;
  readonly message: string;
  readonly ingredientId: string | null;
  readonly foodId: string | null;
  readonly nutrientCode: string | null;
}

/**
 * One nutrient summed across the ingredients that had a usable amount.
 * `partial` means at least one ingredient was left out of `amount`.
 */
export interface NutritionNutrientTotal {
  readonly code: string;
  readonly name: string;
  readonly unit: string;
  readonly amount: number;
  readonly status: NutritionCalculationStatus;
  readonly excludedIngredientIds: readonly string[];
}

/** One ingredient line, in input order, including lines that were not used. */
export interface NutritionIngredientOutcome {
  readonly ingredientId: string;
  readonly foodId: string | null;
  /** Grams used for this line. Null when the line was not calculated. */
  readonly grams: number | null;
  readonly status: NutritionIngredientStatus;
  readonly issues: readonly NutritionCalculationIssue[];
}

export interface NutritionCalculationResult {
  /** `complete` only when `issues` is empty. */
  readonly status: NutritionCalculationStatus;
  /** Null when servings are missing or not a finite number greater than zero. */
  readonly servings: number | null;
  readonly perRecipe: readonly NutritionNutrientTotal[];
  /** Null when servings are invalid. Otherwise each recipe total divided by servings. */
  readonly perServing: readonly NutritionNutrientTotal[] | null;
  readonly ingredients: readonly NutritionIngredientOutcome[];
  /** Empty when `status` is `complete`. Food, ingredient, and serving problems. */
  readonly issues: readonly NutritionCalculationIssue[];
}

interface FoodIndex {
  readonly byId: ReadonlyMap<string, NutritionFoodInput>;
  readonly duplicateIds: ReadonlySet<string>;
}

interface ParsedDecimal {
  readonly ok: true;
  readonly value: number;
}

interface RejectedDecimal {
  readonly ok: false;
  readonly received: string;
}

interface NutrientAddition {
  readonly code: string;
  readonly codeKey: string;
  readonly name: string;
  readonly unit: string;
  readonly unitKey: string;
  readonly amount: number;
  readonly displayTier: NutrientDisplayTier | null;
}

interface TotalDraft {
  code: string;
  codeKey: string;
  name: string;
  unit: string;
  unitKey: string;
  amount: number;
  displayTier: NutrientDisplayTier | null;
}

interface IngredientDraft {
  readonly ingredientId: string;
  readonly foodId: string | null;
  readonly label: string;
  grams: number | null;
  missingAllNutrients: boolean;
  readonly contributed: Set<string>;
  readonly issues: NutritionCalculationIssue[];
}

interface VolumePortion {
  readonly description: string;
  readonly gramWeight: number;
  readonly volumeAmount: number;
  readonly volumeUnit: VolumeUnitId;
}

interface PortionHit {
  readonly priority: number;
  readonly gramsPerUnit: number;
  readonly description: string;
}

type PortionResolution =
  | { readonly kind: 'matched'; readonly gramsPerUnit: number }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous'; readonly message: string }
  | { readonly kind: 'invalid'; readonly message: string };

type GramsResolution =
  | { readonly ok: true; readonly grams: number }
  | { readonly ok: false; readonly issue: NutritionCalculationIssue };

const DENSITY_AGREEMENT = 1e-9;

/**
 * Totals for one recipe.
 *
 * Does not mutate `input`. Does not throw for missing foods, bad quantities,
 * unknown units, or missing nutrients. Those become `issues`, and `status`
 * is `partial`. Throws `TypeError` when `foods` or `ingredients` is not an array.
 */
export function calculateRecipeNutrition(
  input: NutritionCalculationInput,
): NutritionCalculationResult {
  assertInput(input);
  const foods = indexFoods(input.foods);
  const aliases = unitAliases();
  const idCounts = ingredientIdCounts(input.ingredients);
  const drafts = input.ingredients.map((ingredient, index) =>
    prepareIngredient(ingredient, index, foods, aliases, idCounts),
  );
  const totals = new Map<string, TotalDraft>();
  for (const draft of drafts) {
    if (draft.grams === null || draft.foodId === null) {
      continue;
    }
    const food = foods.byId.get(draft.foodId);
    if (food === undefined) {
      continue;
    }
    contributeNutrients(draft, food, totals);
  }
  reportMissingNutrients(drafts, totals);

  const perRecipe = finalizeTotals(drafts, totals);
  const servings = parseServings(input.servings);
  const issues = [
    ...drafts.flatMap((draft) => draft.issues),
    ...(servings.issue === null ? [] : [servings.issue]),
  ];

  return {
    status: issues.length === 0 ? 'complete' : 'partial',
    servings: servings.value,
    perRecipe,
    perServing:
      servings.value === null ? null : scaleTotals(perRecipe, servings.value),
    ingredients: drafts.map(toOutcome),
    issues,
  };
}

function assertInput(input: NutritionCalculationInput): void {
  if (input === null || typeof input !== 'object') {
    throw new TypeError('Nutrition calculation input must be an object.');
  }
  if (!Array.isArray(input.foods)) {
    throw new TypeError('Nutrition calculation foods must be an array.');
  }
  if (!Array.isArray(input.ingredients)) {
    throw new TypeError('Nutrition calculation ingredients must be an array.');
  }
}

function indexFoods(foods: readonly NutritionFoodInput[]): FoodIndex {
  const byId = new Map<string, NutritionFoodInput>();
  const duplicateIds = new Set<string>();
  for (const food of foods) {
    if (food === null || typeof food !== 'object') {
      continue;
    }
    const id = typeof food.id === 'string' ? food.id.trim() : '';
    if (id.length === 0) {
      continue;
    }
    if (byId.has(id) || duplicateIds.has(id)) {
      byId.delete(id);
      duplicateIds.add(id);
      continue;
    }
    byId.set(id, food);
  }
  return { byId, duplicateIds };
}

function ingredientIdCounts(
  ingredients: readonly NutritionIngredientInput[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const ingredient of ingredients) {
    const id = readIngredientId(ingredient);
    if (id === null) {
      continue;
    }
    counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

function prepareIngredient(
  ingredient: NutritionIngredientInput,
  index: number,
  foods: FoodIndex,
  aliases: ReadonlyMap<string, UnitId>,
  idCounts: ReadonlyMap<string, number>,
): IngredientDraft {
  if (ingredient === null || typeof ingredient !== 'object') {
    return emptyDraft(
      '',
      null,
      `at position ${index + 1}`,
      makeIssue({
        code: 'INVALID_INGREDIENT',
        message: `Ingredient at position ${index + 1} is not an object, so it was not calculated.`,
      }),
    );
  }

  const ingredientId = readIngredientId(ingredient);
  if (ingredientId === null) {
    return emptyDraft(
      '',
      null,
      `at position ${index + 1}`,
      makeIssue({
        code: 'INVALID_INGREDIENT',
        message: `Ingredient at position ${index + 1} is missing an id, so it was not calculated.`,
      }),
    );
  }

  const foodId =
    typeof ingredient.foodId === 'string' ? ingredient.foodId.trim() : '';
  const food = foodId.length === 0 ? undefined : foods.byId.get(foodId);
  const label = ingredientLabel(ingredient, food);
  const duplicateIngredient = (idCounts.get(ingredientId) ?? 0) > 1;
  const draft = emptyDraft(
    ingredientId,
    foodId.length === 0 ? null : foodId,
    label,
  );

  if (foodId.length === 0 || food === undefined) {
    if (foods.duplicateIds.has(foodId)) {
      draft.issues.push(
        makeIssue({
          code: 'DUPLICATE_FOOD',
          message: `Ingredient ${label} matches more than one food row. The calculation does not pick a row.`,
          ingredientId,
          foodId,
        }),
      );
    } else {
      draft.issues.push(
        makeIssue({
          code: 'MISSING_FOOD',
          message:
            foodId.length === 0
              ? `Ingredient ${label} is missing a Food link, so it was not calculated.`
              : `Ingredient ${label} has no readable Food, so it was not calculated.`,
          ingredientId,
          foodId: foodId.length === 0 ? null : foodId,
        }),
      );
    }
    pushDuplicateIngredient(draft, duplicateIngredient);
    return draft;
  }

  const quantity = parsePositive(ingredient.quantity);
  if (!quantity.ok) {
    draft.issues.push(
      makeIssue({
        code: 'INVALID_QUANTITY',
        message: `Ingredient ${label} quantity must be a finite number greater than zero, received ${quantity.received}.`,
        ingredientId,
        foodId,
      }),
    );
    pushDuplicateIngredient(draft, duplicateIngredient);
    return draft;
  }

  const grams = resolveGrams(
    quantity.value,
    ingredient.unit,
    food,
    aliases,
    draft,
  );
  if (!grams.ok) {
    draft.issues.push(grams.issue);
    pushDuplicateIngredient(draft, duplicateIngredient);
    return draft;
  }

  draft.grams = grams.grams;
  pushDuplicateIngredient(draft, duplicateIngredient);
  return draft;
}

function resolveGrams(
  amount: number,
  unitValue: unknown,
  food: NutritionFoodInput,
  aliases: ReadonlyMap<string, UnitId>,
  draft: IngredientDraft,
): GramsResolution {
  if (typeof unitValue !== 'string' || unitValue.trim().length === 0) {
    return failure(draft, {
      code: 'UNKNOWN_UNIT',
      message: `Ingredient ${draft.label} unit must be a unit or a FoodPortion, received ${describeReceived(unitValue)}.`,
    });
  }
  const unitText = unitValue.trim();
  const unitId = resolveUnitId(unitText, aliases);
  if (unitId !== null && isMassUnit(unitId)) {
    return massToGrams(amount, unitId, draft);
  }
  if (unitId !== null && isVolumeUnit(unitId)) {
    return volumeToGrams(amount, unitId, unitText, food, aliases, draft);
  }
  if (unitId !== null && getUnit(unitId).dimension === 'length') {
    return failure(draft, {
      code: 'INCOMPATIBLE_UNIT',
      message: `Ingredient ${draft.label} unit "${unitText}" is a length and cannot be converted to grams.`,
    });
  }
  const countUnit =
    unitId !== null && getUnit(unitId).dimension === 'count'
      ? (unitId as CountUnitId)
      : null;
  const matched = matchPortion(food, unitText, countUnit, aliases, draft.label);
  if (matched.kind === 'matched') {
    return scaledGrams(amount, matched.gramsPerUnit, draft, 'INVALID_PORTION');
  }
  if (matched.kind === 'ambiguous') {
    return failure(draft, {
      code: 'AMBIGUOUS_PORTION',
      message: matched.message,
    });
  }
  if (matched.kind === 'invalid') {
    return failure(draft, {
      code: 'INVALID_PORTION',
      message: matched.message,
    });
  }
  if (countUnit !== null || unitId === null) {
    const code = countUnit !== null ? 'UNKNOWN_PORTION' : 'UNKNOWN_UNIT';
    const message =
      countUnit !== null
        ? `Ingredient ${draft.label} unit "${unitText}" does not match a FoodPortion, so that count cannot be converted to grams.`
        : `Ingredient ${draft.label} unit "${unitText}" is not a known unit and does not match a FoodPortion.`;
    return failure(draft, { code, message });
  }
  return failure(draft, {
    code: 'INCOMPATIBLE_UNIT',
    message: `Ingredient ${draft.label} unit "${unitText}" cannot be converted to grams.`,
  });
}

function massToGrams(
  amount: number,
  unit: MassUnitId,
  draft: IngredientDraft,
): GramsResolution {
  return convertToGrams(
    () => convert(quantity(amount, unit), 'g').amount,
    draft,
    'INVALID_QUANTITY',
  );
}

function volumeToGrams(
  amount: number,
  unit: VolumeUnitId,
  unitText: string,
  food: NutritionFoodInput,
  aliases: ReadonlyMap<string, UnitId>,
  draft: IngredientDraft,
): GramsResolution {
  const portions = readPortionList(food);
  if (!portions.ok) {
    return failure(draft, {
      code: 'INVALID_PORTION',
      message: `Ingredient ${draft.label} ${portions.message}`,
    });
  }

  const volume = readVolumePortions(portions.portions, aliases);
  if (volume.valid.length > 0) {
    const chosen = chooseVolumePortion(
      volume.valid,
      unit,
      draft.label,
      unitText,
    );
    if (chosen.kind === 'ambiguous') {
      return failure(draft, {
        code: 'AMBIGUOUS_PORTION',
        message: chosen.message,
      });
    }
    return convertToGrams(
      () =>
        convert(quantity(amount, unit), 'g', {
          density: density(
            quantity(chosen.portion.gramWeight, 'g'),
            quantity(chosen.portion.volumeAmount, chosen.portion.volumeUnit),
          ),
        }).amount,
      draft,
      'INVALID_PORTION',
    );
  }

  const described = matchPortion(food, unitText, null, aliases, draft.label);
  if (described.kind === 'matched') {
    return scaledGrams(
      amount,
      described.gramsPerUnit,
      draft,
      'INVALID_PORTION',
    );
  }
  if (described.kind === 'ambiguous' || described.kind === 'invalid') {
    return failure(draft, {
      code:
        described.kind === 'ambiguous'
          ? 'AMBIGUOUS_PORTION'
          : 'INVALID_PORTION',
      message: described.message,
    });
  }

  const explicit = readDensity(food.densityGramsPerMilliliter);
  if (explicit.kind === 'present') {
    return convertToGrams(
      () =>
        convert(quantity(amount, unit), 'g', {
          density: density(
            quantity(explicit.gramsPerMilliliter, 'g'),
            quantity(1, 'mL'),
          ),
        }).amount,
      draft,
      'INVALID_DENSITY',
    );
  }
  if (explicit.kind === 'invalid') {
    return failure(draft, {
      code: 'INVALID_DENSITY',
      message: `Ingredient ${draft.label} density must be a finite number of grams per milliliter greater than zero, received ${explicit.received}.`,
    });
  }
  if (volume.problem !== null) {
    return failure(draft, {
      code: 'INVALID_PORTION',
      message: `Ingredient ${draft.label} ${volume.problem}`,
    });
  }
  return failure(draft, {
    code: 'MISSING_VOLUME_CONVERSION',
    message: `Ingredient ${draft.label} unit "${unitText}" cannot be converted to grams. No FoodPortion supplies a volume or a matching portion weight, and the food has no density in grams per milliliter.`,
  });
}

function chooseVolumePortion(
  portions: readonly VolumePortion[],
  unit: VolumeUnitId,
  label: string,
  unitText: string,
):
  | { readonly kind: 'one'; readonly portion: VolumePortion }
  | { readonly kind: 'ambiguous'; readonly message: string } {
  const exact = portions.filter((portion) => portion.volumeUnit === unit);
  const pool = exact.length > 0 ? exact : portions;
  const first = pool[0];
  if (first === undefined) {
    return {
      kind: 'ambiguous',
      message: `Ingredient ${label} unit "${unitText}" has no usable FoodPortion.`,
    };
  }
  const expected = gramsPerMilliliter(first);
  const agrees = pool.every((portion) =>
    nearlyEqual(gramsPerMilliliter(portion), expected),
  );
  if (!agrees) {
    const listed = pool.map((portion) => `"${portion.description}"`).join(', ');
    return {
      kind: 'ambiguous',
      message: `Ingredient ${label} unit "${unitText}" matches FoodPortions (${listed}) with different densities. The calculation does not pick one.`,
    };
  }
  return { kind: 'one', portion: first };
}

function gramsPerMilliliter(portion: VolumePortion): number {
  return convert(quantity(1, 'mL'), 'g', {
    density: density(
      quantity(portion.gramWeight, 'g'),
      quantity(portion.volumeAmount, portion.volumeUnit),
    ),
  }).amount;
}

function readVolumePortions(
  portions: readonly NutritionPortionInput[],
  aliases: ReadonlyMap<string, UnitId>,
): { readonly valid: VolumePortion[]; readonly problem: string | null } {
  const valid: VolumePortion[] = [];
  let problem: string | null = null;
  for (const portion of portions) {
    if (portion === null || typeof portion !== 'object') {
      continue;
    }
    const hasAmount =
      portion.volumeAmount !== undefined && portion.volumeAmount !== null;
    const hasUnit =
      portion.volumeUnit !== undefined && portion.volumeUnit !== null;
    if (!hasAmount && !hasUnit) {
      continue;
    }
    const description = portionDescription(portion);
    if (!hasAmount || !hasUnit) {
      problem ??= `FoodPortion "${description}" must set both volume amount and volume unit.`;
      continue;
    }
    const unitId =
      typeof portion.volumeUnit === 'string'
        ? resolveUnitId(portion.volumeUnit, aliases)
        : null;
    if (unitId === null || !isVolumeUnit(unitId)) {
      problem ??= `FoodPortion "${description}" has volume unit ${describeReceived(portion.volumeUnit)}, which is not a volume unit.`;
      continue;
    }
    const volumeAmount = parsePositive(portion.volumeAmount);
    const gramWeight = parsePositive(portion.gramWeight);
    if (!gramWeight.ok) {
      problem ??= `FoodPortion "${description}" has gram weight ${gramWeight.received}, which must be a finite number greater than zero.`;
      continue;
    }
    if (!volumeAmount.ok) {
      problem ??= `FoodPortion "${description}" has volume amount ${volumeAmount.received}, which must be a finite number greater than zero.`;
      continue;
    }
    valid.push({
      description,
      gramWeight: gramWeight.value,
      volumeAmount: volumeAmount.value,
      volumeUnit: unitId,
    });
  }
  return { valid, problem };
}

function matchPortion(
  food: NutritionFoodInput,
  unitText: string,
  countUnit: CountUnitId | null,
  aliases: ReadonlyMap<string, UnitId>,
  label: string,
): PortionResolution {
  const portions = readPortionList(food);
  if (!portions.ok) {
    return {
      kind: 'invalid',
      message: `Ingredient ${label} ${portions.message}`,
    };
  }
  const unitNormalized = normalizeUnitName(unitText);
  const countLabels = countUnit === null ? null : countUnitLabels(countUnit);
  const matches: Array<
    | { readonly kind: 'valid'; readonly hit: PortionHit }
    | {
        readonly kind: 'invalid';
        readonly priority: number;
        readonly message: string;
      }
  > = [];

  for (const portion of portions.portions) {
    if (portion === null || typeof portion !== 'object') {
      continue;
    }
    const id = typeof portion.id === 'string' ? portion.id.trim() : '';
    const description = portionDescription(portion);
    const ranked = rankPortion(
      id,
      description,
      unitText,
      unitNormalized,
      countLabels,
    );
    if (ranked === null) {
      continue;
    }
    const weight = parsePositive(portion.gramWeight);
    if (!weight.ok) {
      matches.push({
        kind: 'invalid',
        priority: ranked.priority,
        message: `Ingredient ${label} FoodPortion "${description}" has gram weight ${weight.received}, which must be a finite number greater than zero.`,
      });
      continue;
    }
    const divisor = ranked.divideByLeading ? ranked.leadingCount : 1;
    matches.push({
      kind: 'valid',
      hit: {
        priority: ranked.priority,
        gramsPerUnit: weight.value / divisor,
        description,
      },
    });
  }

  if (matches.length === 0) {
    return { kind: 'none' };
  }
  const bestPriority = Math.min(
    ...matches.map((match) =>
      match.kind === 'valid' ? match.hit.priority : match.priority,
    ),
  );
  const best = matches.filter(
    (match) =>
      (match.kind === 'valid' ? match.hit.priority : match.priority) ===
      bestPriority,
  );
  const invalid = best.find((match) => match.kind === 'invalid');
  if (invalid !== undefined && invalid.kind === 'invalid') {
    return { kind: 'invalid', message: invalid.message };
  }
  const hits = best.flatMap((match) =>
    match.kind === 'valid' ? [match.hit] : [],
  );
  const first = hits[0];
  if (first === undefined) {
    return { kind: 'none' };
  }
  const agrees = hits.every((hit) =>
    nearlyEqual(hit.gramsPerUnit, first.gramsPerUnit),
  );
  if (!agrees) {
    const listed = hits.map((hit) => `"${hit.description}"`).join(', ');
    return {
      kind: 'ambiguous',
      message: `Ingredient ${label} unit "${unitText}" matches FoodPortions (${listed}) with different gram weights. The calculation does not pick one.`,
    };
  }
  return { kind: 'matched', gramsPerUnit: first.gramsPerUnit };
}

function rankPortion(
  id: string,
  description: string,
  unitText: string,
  unitNormalized: string,
  countLabels: ReadonlySet<string> | null,
): {
  readonly priority: number;
  readonly divideByLeading: boolean;
  readonly leadingCount: number;
} | null {
  if (id.length > 0 && id === unitText.trim()) {
    return { priority: 0, divideByLeading: false, leadingCount: 1 };
  }
  const normalizedDescription = normalizeUnitName(description);
  if (normalizedDescription.length === 0) {
    return null;
  }
  if (
    normalizedDescription === unitNormalized ||
    singularize(normalizedDescription) === singularize(unitNormalized)
  ) {
    return { priority: 1, divideByLeading: false, leadingCount: 1 };
  }
  const stripped = stripLeadingCount(normalizedDescription);
  if (stripped === null) {
    return null;
  }
  const singular = singularize(stripped.label);
  const unitSingular = singularize(unitNormalized);
  const labelMatches =
    stripped.label === unitNormalized ||
    stripped.label === unitSingular ||
    singular === unitNormalized ||
    singular === unitSingular ||
    (countLabels?.has(stripped.label) ?? false) ||
    (countLabels?.has(singular) ?? false);
  if (!labelMatches) {
    return null;
  }
  return {
    priority: 2,
    divideByLeading: true,
    leadingCount: stripped.count,
  };
}

function contributeNutrients(
  draft: IngredientDraft,
  food: NutritionFoodInput,
  totals: Map<string, TotalDraft>,
): void {
  const nutrients = readNutrientList(food);
  if (!nutrients.ok) {
    draft.missingAllNutrients = true;
    draft.issues.push(
      makeIssue({
        code: 'MISSING_NUTRIENTS',
        message: `Ingredient ${draft.label} ${nutrients.message}`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
      }),
    );
    return;
  }
  if (nutrients.nutrients.length === 0) {
    draft.missingAllNutrients = true;
    draft.issues.push(
      makeIssue({
        code: 'MISSING_NUTRIENTS',
        message: `Ingredient ${draft.label} has no nutrient amounts, so its nutrition cannot be included.`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
      }),
    );
    return;
  }

  const grams = draft.grams;
  if (grams === null) {
    return;
  }
  const grouped = new Map<string, NutrientAddition[]>();
  for (const entry of nutrients.nutrients) {
    const parsed = parseNutrient(entry, draft);
    if (!parsed.ok) {
      draft.issues.push(parsed.issue);
      continue;
    }
    const list = grouped.get(parsed.addition.codeKey) ?? [];
    list.push(parsed.addition);
    grouped.set(parsed.addition.codeKey, list);
  }

  for (const [codeKey, additions] of grouped) {
    const first = additions[0];
    if (first === undefined) {
      continue;
    }
    if (additions.length > 1) {
      draft.issues.push(
        makeIssue({
          code: 'DUPLICATE_NUTRIENT',
          message: `Ingredient ${draft.label} lists ${first.name} more than once. Those amounts were not included.`,
          ingredientId: draft.ingredientId,
          foodId: draft.foodId,
          nutrientCode: first.code,
        }),
      );
      continue;
    }
    const existing = totals.get(codeKey);
    if (existing !== undefined && existing.unitKey !== first.unitKey) {
      draft.issues.push(
        makeIssue({
          code: 'NUTRIENT_UNIT_MISMATCH',
          message: `Ingredient ${draft.label} ${first.name} has unit "${first.unit}", which does not match "${existing.unit}" already used for that nutrient. The amount was not included.`,
          ingredientId: draft.ingredientId,
          foodId: draft.foodId,
          nutrientCode: first.code,
        }),
      );
      continue;
    }
    // Divide the per-100 g amount first so 100 per 100 g stays equal to the
    // gram weight. Dividing the grams first rounds that case twice.
    const amount = grams * (first.amount / 100);
    if (!Number.isFinite(amount)) {
      draft.issues.push(
        makeIssue({
          code: 'INVALID_NUTRIENT',
          message: `Ingredient ${draft.label} ${first.name} amount is not a finite number.`,
          ingredientId: draft.ingredientId,
          foodId: draft.foodId,
          nutrientCode: first.code,
        }),
      );
      continue;
    }
    if (existing === undefined) {
      totals.set(codeKey, {
        code: first.code,
        codeKey,
        name: first.name,
        unit: first.unit,
        unitKey: first.unitKey,
        amount,
        displayTier: first.displayTier,
      });
    } else {
      existing.amount += amount;
    }
    draft.contributed.add(codeKey);
  }
}

function reportMissingNutrients(
  drafts: readonly IngredientDraft[],
  totals: ReadonlyMap<string, TotalDraft>,
): void {
  const cores = [...totals.values()]
    .filter((total) => isCoreWarningNutrient(total.code, total.displayTier))
    .sort((left, right) => left.name.localeCompare(right.name));
  for (const draft of drafts) {
    if (draft.grams === null || draft.missingAllNutrients) {
      continue;
    }
    const missing = cores.filter(
      (total) =>
        !draft.contributed.has(total.codeKey) &&
        !hasNutrientIssue(draft.issues, total.code) &&
        !hasNutrientIssue(draft.issues, total.codeKey),
    );
    if (missing.length === 0) {
      continue;
    }
    const names = missing.map((total) => total.name);
    const listed = joinNames(names);
    const only = missing.length === 1 ? missing[0] : undefined;
    draft.issues.push(
      makeIssue({
        code: 'MISSING_NUTRIENT',
        message:
          missing.length === 1
            ? `Ingredient ${draft.label} is missing ${listed}, so that total does not include this ingredient.`
            : `Ingredient ${draft.label} is missing ${listed}, so those totals do not include this ingredient.`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
        nutrientCode: only?.code ?? null,
      }),
    );
  }
}

function finalizeTotals(
  drafts: readonly IngredientDraft[],
  totals: ReadonlyMap<string, TotalDraft>,
): NutritionNutrientTotal[] {
  return [...totals.values()]
    .sort((left, right) => left.code.localeCompare(right.code))
    .map((total) => {
      const excludedIngredientIds = drafts
        .filter((draft) => !draft.contributed.has(total.codeKey))
        .map((draft) => draft.ingredientId);
      return {
        code: total.code,
        name: total.name,
        unit: total.unit,
        amount: total.amount,
        status: excludedIngredientIds.length === 0 ? 'complete' : 'partial',
        excludedIngredientIds,
      };
    });
}

function scaleTotals(
  totals: readonly NutritionNutrientTotal[],
  servings: number,
): NutritionNutrientTotal[] {
  return totals.map((total) => ({
    code: total.code,
    name: total.name,
    unit: total.unit,
    amount: total.amount / servings,
    status: total.status,
    excludedIngredientIds: total.excludedIngredientIds,
  }));
}

function parseServings(value: unknown): {
  readonly value: number | null;
  readonly issue: NutritionCalculationIssue | null;
} {
  const parsed = parsePositive(value);
  if (!parsed.ok) {
    return {
      value: null,
      issue: makeIssue({
        code: 'INVALID_SERVINGS',
        message: `Servings must be a finite number greater than zero, received ${parsed.received}. Per-serving totals were not calculated.`,
      }),
    };
  }
  return { value: parsed.value, issue: null };
}

function parseNutrient(
  entry: NutritionNutrientInput,
  draft: IngredientDraft,
):
  | { readonly ok: true; readonly addition: NutrientAddition }
  | { readonly ok: false; readonly issue: NutritionCalculationIssue } {
  if (entry === null || typeof entry !== 'object') {
    return {
      ok: false,
      issue: makeIssue({
        code: 'INVALID_NUTRIENT',
        message: `Ingredient ${draft.label} has a nutrient that is not an object.`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
      }),
    };
  }
  const code = typeof entry.code === 'string' ? entry.code.trim() : '';
  const nutrientName =
    typeof entry.name === 'string' && entry.name.trim().length > 0
      ? entry.name.trim()
      : 'a nutrient';
  if (code.length === 0) {
    return {
      ok: false,
      issue: makeIssue({
        code: 'INVALID_NUTRIENT',
        message: `Ingredient ${draft.label} has a nutrient with an empty code.`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
      }),
    };
  }
  if (typeof entry.unit !== 'string' || entry.unit.trim().length === 0) {
    return {
      ok: false,
      issue: makeIssue({
        code: 'INVALID_NUTRIENT',
        message: `Ingredient ${draft.label} ${nutrientName} is missing a unit.`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
        nutrientCode: code,
      }),
    };
  }
  if (entry.name !== undefined && typeof entry.name !== 'string') {
    return {
      ok: false,
      issue: makeIssue({
        code: 'INVALID_NUTRIENT',
        message: `Ingredient ${draft.label} nutrient name must be text.`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
        nutrientCode: code,
      }),
    };
  }
  const amount = parseDecimal(entry.amountPer100g);
  if (!amount.ok || amount.value < 0) {
    return {
      ok: false,
      issue: makeIssue({
        code: 'INVALID_NUTRIENT',
        message: `Ingredient ${draft.label} ${nutrientName} amount per 100 g must be a finite number zero or greater, received ${amount.ok ? String(amount.value) : amount.received}.`,
        ingredientId: draft.ingredientId,
        foodId: draft.foodId,
        nutrientCode: code,
      }),
    };
  }
  const name = entry.name?.trim() ?? '';
  return {
    ok: true,
    addition: {
      code,
      codeKey: code.toUpperCase(),
      name: name.length > 0 ? name : code,
      unit: entry.unit.trim(),
      unitKey: entry.unit.trim().toLowerCase(),
      amount: amount.value,
      displayTier: readDisplayTier(entry.displayTier),
    },
  };
}

function readNutrientList(
  food: NutritionFoodInput,
):
  | { readonly ok: true; readonly nutrients: readonly NutritionNutrientInput[] }
  | { readonly ok: false; readonly message: string } {
  const value: unknown = food.nutrients;
  if (value === undefined || value === null) {
    return { ok: true, nutrients: [] };
  }
  if (!Array.isArray(value)) {
    return {
      ok: false,
      message: 'nutrients must be a list, so its nutrition cannot be included.',
    };
  }
  return { ok: true, nutrients: value as readonly NutritionNutrientInput[] };
}

function readPortionList(
  food: NutritionFoodInput,
):
  | { readonly ok: true; readonly portions: readonly NutritionPortionInput[] }
  | { readonly ok: false; readonly message: string } {
  const value: unknown = food.portions;
  if (value === undefined || value === null) {
    return { ok: true, portions: [] };
  }
  if (!Array.isArray(value)) {
    return { ok: false, message: 'portions must be a list.' };
  }
  return { ok: true, portions: value as readonly NutritionPortionInput[] };
}

function readDensity(
  value: string | number | null | undefined,
):
  | { readonly kind: 'absent' }
  | { readonly kind: 'present'; readonly gramsPerMilliliter: number }
  | { readonly kind: 'invalid'; readonly received: string } {
  if (value === undefined || value === null) {
    return { kind: 'absent' };
  }
  const parsed = parsePositive(value);
  if (!parsed.ok) {
    return { kind: 'invalid', received: parsed.received };
  }
  return { kind: 'present', gramsPerMilliliter: parsed.value };
}

function convertToGrams(
  run: () => number,
  draft: IngredientDraft,
  code: NutritionIssueCode,
): GramsResolution {
  try {
    const grams = run();
    if (!Number.isFinite(grams) || grams <= 0) {
      return failure(draft, {
        code,
        message: `Ingredient ${draft.label} did not convert to a positive gram weight.`,
      });
    }
    return { ok: true, grams };
  } catch (error) {
    if (error instanceof UnitError) {
      return failure(draft, {
        code,
        message: `Ingredient ${draft.label} ${error.message}`,
      });
    }
    throw error;
  }
}

function scaledGrams(
  amount: number,
  gramsPerUnit: number,
  draft: IngredientDraft,
  code: NutritionIssueCode,
): GramsResolution {
  const grams = amount * gramsPerUnit;
  if (!Number.isFinite(grams) || grams <= 0) {
    return failure(draft, {
      code,
      message: `Ingredient ${draft.label} did not convert to a positive gram weight.`,
    });
  }
  return { ok: true, grams };
}

function failure(
  draft: IngredientDraft,
  values: { readonly code: NutritionIssueCode; readonly message: string },
): GramsResolution {
  return {
    ok: false,
    issue: makeIssue({
      code: values.code,
      message: values.message,
      ingredientId: draft.ingredientId,
      foodId: draft.foodId,
    }),
  };
}

function emptyDraft(
  ingredientId: string,
  foodId: string | null,
  label: string,
  firstIssue?: NutritionCalculationIssue,
): IngredientDraft {
  return {
    ingredientId,
    foodId,
    label,
    grams: null,
    missingAllNutrients: false,
    contributed: new Set<string>(),
    issues: firstIssue === undefined ? [] : [firstIssue],
  };
}

function pushDuplicateIngredient(
  draft: IngredientDraft,
  duplicate: boolean,
): void {
  if (!duplicate) {
    return;
  }
  draft.issues.push(
    makeIssue({
      code: 'DUPLICATE_INGREDIENT_ID',
      message: `Ingredient ${draft.label} uses an id that appears more than once. Each line is still listed, and the result is partial.`,
      ingredientId: draft.ingredientId,
      foodId: draft.foodId,
    }),
  );
}

function toOutcome(draft: IngredientDraft): NutritionIngredientOutcome {
  const status: NutritionIngredientStatus =
    draft.grams === null
      ? 'uncalculated'
      : draft.issues.length > 0
        ? 'partial'
        : 'calculated';
  return {
    ingredientId: draft.ingredientId,
    foodId: draft.foodId,
    grams: draft.grams,
    status,
    issues: draft.issues,
  };
}

function hasNutrientIssue(
  issues: readonly NutritionCalculationIssue[],
  code: string,
): boolean {
  return issues.some(
    (issue) =>
      issue.nutrientCode === code &&
      (issue.code === 'INVALID_NUTRIENT' ||
        issue.code === 'DUPLICATE_NUTRIENT' ||
        issue.code === 'NUTRIENT_UNIT_MISMATCH'),
  );
}

function makeIssue(values: {
  readonly code: NutritionIssueCode;
  readonly message: string;
  readonly ingredientId?: string | null;
  readonly foodId?: string | null;
  readonly nutrientCode?: string | null;
}): NutritionCalculationIssue {
  return {
    code: values.code,
    message: values.message,
    ingredientId: values.ingredientId ?? null,
    foodId: values.foodId ?? null,
    nutrientCode: values.nutrientCode ?? null,
  };
}

function readIngredientId(ingredient: NutritionIngredientInput): string | null {
  if (ingredient === null || typeof ingredient !== 'object') {
    return null;
  }
  if (typeof ingredient.id !== 'string') {
    return null;
  }
  const trimmed = ingredient.id.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function ingredientLabel(
  ingredient: NutritionIngredientInput,
  food: NutritionFoodInput | undefined,
): string {
  const ingredientName = readOptionalName(ingredient.name);
  if (ingredientName !== null) {
    return `"${ingredientName}"`;
  }
  const foodName = food === undefined ? null : readFoodName(food);
  return foodName === null ? 'this ingredient' : `"${foodName}"`;
}

function readOptionalName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function readDisplayTier(value: unknown): NutrientDisplayTier | null {
  if (value === 'core' || value === 'vitamin_mineral' || value === 'detailed') {
    return value;
  }
  return null;
}

function isCoreWarningNutrient(
  code: string,
  displayTier: NutrientDisplayTier | null,
): boolean {
  const key = code.trim().toLowerCase();
  if (displayTier === 'core' || CORE_WARNING_CODES.has(key)) {
    return true;
  }
  if (
    displayTier === 'vitamin_mineral' ||
    displayTier === 'detailed' ||
    CANONICAL_NON_CORE_CODES.has(key)
  ) {
    return false;
  }
  return !/^[0-9]+(?:\.[0-9]+)?$/.test(key);
}

const CORE_WARNING_CODES = new Set([
  'calories',
  'total_fat',
  'saturated_fat',
  'trans_fat',
  'cholesterol',
  'sodium',
  'total_carbohydrates',
  'dietary_fiber',
  'total_sugars',
  'added_sugars',
  'protein',
  'enerc_kcal',
  'enerc',
  'procnt',
  'fat',
  'chocdf',
  'fibtg',
  'sugar',
  'fasat',
  'fatrn',
  'chole',
  'na',
  '208',
  '957',
  '958',
  '203',
  '204',
  '205',
  '291',
  '269',
  '539',
  '606',
  '605',
  '601',
  '307',
]);

const CANONICAL_NON_CORE_CODES = new Set([
  'monounsaturated_fat',
  'polyunsaturated_fat',
  'vitamin_a_rae',
  'retinol',
  'beta_carotene',
  'alpha_carotene',
  'beta_cryptoxanthin',
  'vitamin_c',
  'vitamin_d',
  'vitamin_d2',
  'vitamin_d3',
  'vitamin_e',
  'vitamin_k',
  'vitamin_k1',
  'vitamin_k2',
  'thiamin',
  'riboflavin',
  'niacin',
  'pantothenic_acid',
  'vitamin_b6',
  'folate_dfe',
  'food_folate',
  'folic_acid',
  'vitamin_b12',
  'choline',
  'calcium',
  'iron',
  'magnesium',
  'phosphorus',
  'potassium',
  'zinc',
  'copper',
  'manganese',
  'selenium',
  'fluoride',
  'iodine',
  'energy_kj',
  'water',
  'ash',
  'alcohol',
  'caffeine',
  'theobromine',
  'starch',
  'sucrose',
  'glucose',
  'fructose',
  'lactose',
  'maltose',
  'galactose',
  'ala',
  'epa',
  'dha',
  'dpa',
  'vitamin_a_iu',
  'vitamin_d_iu',
  'folate_total',
  'vitamin_k_dihydro',
  'lutein_zeaxanthin',
  'lycopene',
  'tryptophan',
  'threonine',
  'isoleucine',
  'leucine',
  'lysine',
  'methionine',
  'cystine',
  'phenylalanine',
  'tyrosine',
  'valine',
  'arginine',
  'histidine',
  'alanine',
  'aspartic_acid',
  'glutamic_acid',
  'glycine',
  'proline',
  'serine',
  'hydroxyproline',
  'cysteine',
]);

function joinNames(names: readonly string[]): string {
  if (names.length === 0) {
    return 'core nutrients';
  }
  if (names.length === 1) {
    return names[0] ?? 'a core nutrient';
  }
  if (names.length === 2) {
    return `${names[0]} and ${names[1]}`;
  }
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

function readFoodName(food: NutritionFoodInput): string | null {
  if (typeof food.name !== 'string') {
    return null;
  }
  const trimmed = food.name.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function portionDescription(portion: NutritionPortionInput): string {
  if (
    typeof portion.description === 'string' &&
    portion.description.trim().length > 0
  ) {
    return portion.description.trim();
  }
  if (typeof portion.id === 'string' && portion.id.trim().length > 0) {
    return portion.id.trim();
  }
  return 'portion';
}

function parsePositive(value: unknown): ParsedDecimal | RejectedDecimal {
  const parsed = parseDecimal(value);
  if (!parsed.ok || parsed.value <= 0) {
    return parsed.ok ? { ok: false, received: String(parsed.value) } : parsed;
  }
  return parsed;
}

function parseDecimal(value: unknown): ParsedDecimal | RejectedDecimal {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return {
        ok: false,
        received: Number.isNaN(value) ? 'NaN' : String(value),
      };
    }
    return { ok: true, value };
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
      return {
        ok: false,
        received: trimmed.length === 0 ? '""' : `"${trimmed}"`,
      };
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      return { ok: false, received: `"${trimmed}"` };
    }
    return { ok: true, value: parsed };
  }
  return { ok: false, received: describeReceived(value) };
}

function describeReceived(value: unknown): string {
  if (typeof value === 'string') {
    return value.length === 0 ? '""' : `"${value}"`;
  }
  if (typeof value === 'number') {
    return Number.isNaN(value) ? 'NaN' : String(value);
  }
  if (value === null) {
    return 'null';
  }
  if (value === undefined) {
    return 'undefined';
  }
  return typeof value;
}

/**
 * `@vita/units` normalizes aliases internally. This matches that rule:
 * trim, lowercase, turn periods into spaces, and collapse whitespace.
 */
function normalizeUnitName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replaceAll('.', ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularize(word: string): string {
  if (word.length <= 3) {
    return word;
  }
  if (/(?:shes|ches|sses|xes|zes)$/.test(word)) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

function stripLeadingCount(
  normalized: string,
): { readonly count: number; readonly label: string } | null {
  const match = /^(\d+(?:\.\d+)?) (.+)$/.exec(normalized);
  const countText = match?.[1];
  const label = match?.[2];
  if (countText === undefined || label === undefined || label.length === 0) {
    return null;
  }
  const count = Number(countText);
  if (!Number.isFinite(count) || count <= 0) {
    return null;
  }
  return { count, label };
}

function countUnitLabels(unit: CountUnitId): ReadonlySet<string> {
  const definition = getUnit(unit);
  return new Set(
    [
      definition.id,
      definition.singular,
      definition.plural,
      ...definition.aliases,
    ].map((name) => normalizeUnitName(name)),
  );
}

function unitAliases(): ReadonlyMap<string, UnitId> {
  const aliases = new Map<string, UnitId>();
  for (const unit of listUnits()) {
    const names = [
      unit.id,
      unit.symbol,
      unit.singular,
      unit.plural,
      ...unit.aliases,
    ];
    for (const name of names) {
      const key = normalizeUnitName(name);
      const existing = aliases.get(key);
      if (existing !== undefined && existing !== unit.id) {
        throw new Error(
          `Unit alias "${key}" matches both ${existing} and ${unit.id}.`,
        );
      }
      aliases.set(key, unit.id);
    }
  }
  return aliases;
}

function resolveUnitId(
  name: string,
  aliases: ReadonlyMap<string, UnitId>,
): UnitId | null {
  const trimmed = name.trim();
  if (isUnitId(trimmed)) {
    return trimmed;
  }
  return aliases.get(normalizeUnitName(trimmed)) ?? null;
}

function nearlyEqual(left: number, right: number): boolean {
  const difference = Math.abs(left - right);
  const scale = Math.max(Math.abs(left), Math.abs(right), 1);
  return difference <= scale * DENSITY_AGREEMENT;
}
