import {
  isFileAssetStatus,
  readNutrientDisplayMetadata,
  RECIPE_NUTRITION_INGREDIENT_STATUSES,
  RECIPE_NUTRITION_SERVINGS_SOURCES,
  RECIPE_NUTRITION_STATUSES,
  RECIPE_QUANTITY_FORMATS,
  type RecipeExtraTimeResponse,
  type RecipeHeadingResponse,
  type RecipeIngredientResponse,
  type RecipeListResponse,
  type RecipeNutritionIngredientStatus,
  type RecipeNutritionIssue,
  type RecipeNutritionResponse,
  type RecipeNutrientTotal,
  type RecipePhoto,
  type RecipeResponse,
  type RecipeStepResponse,
  type RecipeSubRecipeResponse,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

const RECIPE_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RecipeSearchInput {
  q?: string;
  tag?: string;
  maxTotalMinutes?: number;
}

export interface RecipeNutritionQuery {
  servings?: string;
}

export function recipeSearchUrl(
  baseUrl: string,
  input: RecipeSearchInput = {},
): string {
  const params = new URLSearchParams();
  const query = input.q?.trim() ?? '';
  const tag = input.tag?.trim() ?? '';
  if (query !== '') {
    params.set('q', query);
  }
  if (tag !== '') {
    params.set('tag', tag);
  }
  if (input.maxTotalMinutes !== undefined) {
    if (!Number.isInteger(input.maxTotalMinutes) || input.maxTotalMinutes < 0) {
      throw new ApiClientError(
        'Max total time must be a whole number of minutes.',
        { status: null, url: `${baseUrl}/recipes` },
      );
    }
    params.set('maxTotalMinutes', String(input.maxTotalMinutes));
  }
  const queryString = params.toString();
  return queryString === ''
    ? `${baseUrl}/recipes`
    : `${baseUrl}/recipes?${queryString}`;
}

export function recipeUrl(baseUrl: string, id: string): string {
  if (!RECIPE_ID.test(id)) {
    throw new ApiClientError(`Recipe id "${id}" must be a UUID.`, {
      status: null,
      url: `${baseUrl}/recipes/${id}`,
    });
  }
  return `${baseUrl}/recipes/${encodeURIComponent(id)}`;
}

export function recipePhotoUrl(baseUrl: string, id: string): string {
  return `${recipeUrl(baseUrl, id)}/photo`;
}

export function recipeNutritionUrl(
  baseUrl: string,
  id: string,
  input: RecipeNutritionQuery = {},
): string {
  const url = `${recipeUrl(baseUrl, id)}/nutrition`;
  const servings = input.servings?.trim() ?? '';
  if (servings === '') {
    return url;
  }
  const params = new URLSearchParams();
  params.set('servings', servings);
  return `${url}?${params.toString()}`;
}

export function parseRecipeList(
  value: unknown,
  url: string,
  status: number,
): RecipeListResponse {
  const label = 'GET /recipes';
  if (!isRecord(value) || !Array.isArray(value.recipes)) {
    throw new ApiClientError(`${label} returned a body that is not a list.`, {
      status,
      url,
    });
  }
  return {
    recipes: value.recipes.map((recipe) =>
      parseRecipe(recipe, url, status, label),
    ),
  };
}

export function parseRecipe(
  value: unknown,
  url: string,
  status: number,
  label = 'GET /recipes/:id',
): RecipeResponse {
  if (!isRecord(value)) {
    throw new ApiClientError(`${label} returned a body that is not a recipe.`, {
      status,
      url,
    });
  }
  const unitSystem = value.unitSystem;
  if (
    unitSystem !== null &&
    unitSystem !== 'IMPERIAL' &&
    unitSystem !== 'METRIC'
  ) {
    throw new ApiClientError(`${label} returned an unknown unit system.`, {
      status,
      url,
    });
  }
  return {
    id: readString(value.id, 'id', label, url, status),
    householdId: readString(
      value.householdId,
      'householdId',
      label,
      url,
      status,
    ),
    moduleId: readString(value.moduleId, 'moduleId', label, url, status),
    title: readString(value.title, 'title', label, url, status),
    description: readNullableString(
      value.description,
      'description',
      label,
      url,
      status,
    ),
    prepMinutes: readMinutes(
      value.prepMinutes,
      'prepMinutes',
      label,
      url,
      status,
    ),
    cookMinutes: readMinutes(
      value.cookMinutes,
      'cookMinutes',
      label,
      url,
      status,
    ),
    extraTimes: readExtraTimes(
      value.extraTimes,
      'extra times',
      label,
      url,
      status,
    ),
    servings: readString(value.servings, 'servings', label, url, status),
    sourceUrl: readNullableString(
      value.sourceUrl,
      'sourceUrl',
      label,
      url,
      status,
    ),
    unitSystem,
    tags: readStringList(value.tags, 'tags', label, url, status),
    photo: parsePhoto(value.photo, url, status, label),
    ingredients: readIngredients(value.ingredients, label, url, status),
    steps: readSteps(value.steps, label, url, status),
    ingredientHeadings: readHeadings(
      value.ingredientHeadings,
      'ingredient headings',
      label,
      url,
      status,
    ),
    stepHeadings: readHeadings(
      value.stepHeadings,
      'step headings',
      label,
      url,
      status,
    ),
    createdById: readNullableString(
      value.createdById,
      'createdById',
      label,
      url,
      status,
    ),
    lastCookedAt: readNullableTimestamp(
      value.lastCookedAt,
      'lastCookedAt',
      label,
      url,
      status,
    ),
    createdAt: readString(value.createdAt, 'createdAt', label, url, status),
    updatedAt: readString(value.updatedAt, 'updatedAt', label, url, status),
  };
}

export function parseRecipeNutrition(
  value: unknown,
  url: string,
  status: number,
): RecipeNutritionResponse {
  const label = 'GET /recipes/:id/nutrition';
  if (!isRecord(value)) {
    throw new ApiClientError(
      `${label} returned a body that is not nutrition.`,
      { status, url },
    );
  }
  const nutritionStatus = readUnion(
    value.status,
    RECIPE_NUTRITION_STATUSES,
    'status',
    label,
    url,
    status,
  );
  const servingsSource = readUnion(
    value.servingsSource,
    RECIPE_NUTRITION_SERVINGS_SOURCES,
    'servingsSource',
    label,
    url,
    status,
  );
  if (!Array.isArray(value.perRecipe)) {
    throw new ApiClientError(
      `${label} returned perRecipe that is not a list.`,
      {
        status,
        url,
      },
    );
  }
  if (value.perServing !== null && !Array.isArray(value.perServing)) {
    throw new ApiClientError(
      `${label} returned perServing that is not a list.`,
      { status, url },
    );
  }
  if (!Array.isArray(value.ingredients) || !Array.isArray(value.issues)) {
    throw new ApiClientError(
      `${label} returned ingredients or issues that are not a list.`,
      { status, url },
    );
  }
  return {
    recipeId: readString(value.recipeId, 'recipeId', label, url, status),
    storedServings: readString(
      value.storedServings,
      'storedServings',
      label,
      url,
      status,
    ),
    servings: readString(value.servings, 'servings', label, url, status),
    servingsSource,
    status: nutritionStatus,
    perRecipe: value.perRecipe.map((entry) =>
      readNutrient(entry, label, url, status),
    ),
    perServing:
      value.perServing === null
        ? null
        : value.perServing.map((entry) =>
            readNutrient(entry, label, url, status),
          ),
    ingredients: value.ingredients.map((entry) =>
      readNutritionIngredient(entry, label, url, status),
    ),
    issues: value.issues.map((entry) => readIssue(entry, label, url, status)),
  };
}

function parsePhoto(
  value: unknown,
  url: string,
  status: number,
  label: string,
): RecipePhoto | null {
  if (value === null) {
    return null;
  }
  if (!isRecord(value)) {
    throw new ApiClientError(
      `${label} returned a photo that is not an object.`,
      {
        status,
        url,
      },
    );
  }
  const photoStatus = value.status;
  if (typeof photoStatus !== 'string' || !isFileAssetStatus(photoStatus)) {
    throw new ApiClientError(`${label} returned an unknown photo status.`, {
      status,
      url,
    });
  }
  if (typeof value.hasThumbnail !== 'boolean') {
    throw new ApiClientError(
      `${label} returned an invalid photo thumbnail flag.`,
      {
        status,
        url,
      },
    );
  }
  return {
    id: readString(value.id, 'photo id', label, url, status),
    mimeType: readNullableString(
      value.mimeType,
      'mimeType',
      label,
      url,
      status,
    ),
    byteSize: readByteSize(value.byteSize, label, url, status),
    status: photoStatus,
    hasThumbnail: value.hasThumbnail,
    contentUrl: absoluteFileUrl(
      url,
      readString(value.contentUrl, 'contentUrl', label, url, status),
      label,
      status,
    ),
    thumbnailUrl: absoluteNullableFileUrl(
      url,
      readNullableString(
        value.thumbnailUrl,
        'thumbnailUrl',
        label,
        url,
        status,
      ),
      label,
      status,
    ),
  };
}

function readIngredients(
  value: unknown,
  label: string,
  url: string,
  status: number,
): RecipeIngredientResponse[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(
      `${label} returned ingredients that are not a list.`,
      {
        status,
        url,
      },
    );
  }
  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new ApiClientError(
        `${label} returned an ingredient that is not an object.`,
        { status, url },
      );
    }
    const position = readPosition(entry.position, label, url, status);
    return {
      id: readString(entry.id, 'ingredient id', label, url, status),
      position,
      quantity: readString(entry.quantity, 'quantity', label, url, status),
      quantityDisplay: readString(
        entry.quantityDisplay,
        'quantityDisplay',
        label,
        url,
        status,
      ),
      quantityFormat: readUnion(
        entry.quantityFormat,
        RECIPE_QUANTITY_FORMATS,
        'quantityFormat',
        label,
        url,
        status,
      ),
      quantityNumerator: readString(
        entry.quantityNumerator,
        'quantityNumerator',
        label,
        url,
        status,
      ),
      quantityDenominator: readString(
        entry.quantityDenominator,
        'quantityDenominator',
        label,
        url,
        status,
      ),
      unit: readString(entry.unit, 'unit', label, url, status),
      foodId: readNullableString(entry.foodId, 'foodId', label, url, status),
      subRecipeId: readOptionalNullableString(
        entry.subRecipeId,
        'subRecipeId',
        label,
        url,
        status,
      ),
      subRecipe: readSubRecipe(entry.subRecipe, label, url, status),
      name: readString(entry.name, 'ingredient name', label, url, status),
      note: readNullableString(entry.note, 'note', label, url, status),
    };
  });
}

function readSubRecipe(
  value: unknown,
  label: string,
  url: string,
  status: number,
): RecipeSubRecipeResponse | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!isRecord(value)) {
    throw new ApiClientError(
      `${label} returned a sub-recipe that is not an object.`,
      { status, url },
    );
  }
  return {
    id: readString(value.id, 'sub-recipe id', label, url, status),
    title: readString(value.title, 'sub-recipe title', label, url, status),
    servings: readString(
      value.servings,
      'sub-recipe servings',
      label,
      url,
      status,
    ),
    prepMinutes: readMinutes(
      value.prepMinutes,
      'sub-recipe prepMinutes',
      label,
      url,
      status,
    ),
    cookMinutes: readMinutes(
      value.cookMinutes,
      'sub-recipe cookMinutes',
      label,
      url,
      status,
    ),
    extraTimes: readExtraTimes(
      value.extraTimes,
      'sub-recipe extra times',
      label,
      url,
      status,
    ),
    scale: readString(value.scale, 'sub-recipe scale', label, url, status),
    ingredients: readIngredients(value.ingredients, label, url, status),
    steps: readSteps(value.steps, label, url, status),
    ingredientHeadings: readHeadings(
      value.ingredientHeadings,
      'sub-recipe ingredient headings',
      label,
      url,
      status,
    ),
    stepHeadings: readHeadings(
      value.stepHeadings,
      'sub-recipe step headings',
      label,
      url,
      status,
    ),
  };
}

function readExtraTimes(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): RecipeExtraTimeResponse[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new ApiClientError(
      `${label} returned ${field} that are not a list.`,
      {
        status,
        url,
      },
    );
  }
  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new ApiClientError(
        `${label} returned an extra time that is not an object.`,
        { status, url },
      );
    }
    const minutes = readMinutes(
      entry.minutes,
      'extra time minutes',
      label,
      url,
      status,
    );
    if (minutes === null) {
      throw new ApiClientError(
        `${label} returned an extra time without minutes.`,
        { status, url },
      );
    }
    return {
      id: readString(entry.id, 'extra time id', label, url, status),
      position: readPosition(entry.position, label, url, status),
      name: readString(entry.name, 'extra time name', label, url, status),
      minutes,
    };
  });
}

function readHeadings(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): RecipeHeadingResponse[] {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new ApiClientError(
      `${label} returned ${field} that are not a list.`,
      {
        status,
        url,
      },
    );
  }
  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new ApiClientError(
        `${label} returned a heading that is not an object.`,
        { status, url },
      );
    }
    return {
      id: readString(entry.id, 'heading id', label, url, status),
      position: readPosition(entry.position, label, url, status),
      beforeIndex: readPosition(entry.beforeIndex, label, url, status),
      name: readString(entry.name, 'heading name', label, url, status),
    };
  });
}

function readSteps(
  value: unknown,
  label: string,
  url: string,
  status: number,
): RecipeStepResponse[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(`${label} returned steps that are not a list.`, {
      status,
      url,
    });
  }
  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new ApiClientError(
        `${label} returned a step that is not an object.`,
        {
          status,
          url,
        },
      );
    }
    return {
      id: readString(entry.id, 'step id', label, url, status),
      position: readPosition(entry.position, label, url, status),
      text: readString(entry.text, 'step text', label, url, status),
    };
  });
}

function readNutrient(
  value: unknown,
  label: string,
  url: string,
  status: number,
): RecipeNutrientTotal {
  if (!isRecord(value)) {
    throw new ApiClientError(
      `${label} returned a nutrient that is not an object.`,
      {
        status,
        url,
      },
    );
  }
  if (!Array.isArray(value.excludedIngredientIds)) {
    throw new ApiClientError(
      `${label} returned excluded ingredients that are not a list.`,
      { status, url },
    );
  }
  return {
    code: readString(value.code, 'nutrient code', label, url, status),
    name: readString(value.name, 'nutrient name', label, url, status),
    unit: readString(value.unit, 'nutrient unit', label, url, status),
    amount: readAmount(value.amount, label, url, status),
    status: readUnion(
      value.status,
      RECIPE_NUTRITION_STATUSES,
      'nutrient status',
      label,
      url,
      status,
    ),
    excludedIngredientIds: value.excludedIngredientIds.map((id) => {
      if (typeof id !== 'string' || id === '') {
        throw new ApiClientError(
          `${label} returned an invalid excluded ingredient.`,
          { status, url },
        );
      }
      return id;
    }),
    ...readNutrientDisplayMetadata(value),
  };
}

function readNutritionIngredient(
  value: unknown,
  label: string,
  url: string,
  status: number,
) {
  if (!isRecord(value) || !Array.isArray(value.issues)) {
    throw new ApiClientError(
      `${label} returned a nutrition ingredient that is not an object.`,
      { status, url },
    );
  }
  const grams = value.grams;
  if (
    grams !== null &&
    (typeof grams !== 'number' || !Number.isFinite(grams))
  ) {
    throw new ApiClientError(`${label} returned an invalid gram weight.`, {
      status,
      url,
    });
  }
  return {
    ingredientId: readString(
      value.ingredientId,
      'ingredientId',
      label,
      url,
      status,
    ),
    name: readString(value.name, 'ingredient name', label, url, status),
    quantity: readString(value.quantity, 'quantity', label, url, status),
    unit: readString(value.unit, 'unit', label, url, status),
    foodId: readNullableString(value.foodId, 'foodId', label, url, status),
    grams,
    status: readUnion(
      value.status,
      RECIPE_NUTRITION_INGREDIENT_STATUSES,
      'ingredient status',
      label,
      url,
      status,
    ) satisfies RecipeNutritionIngredientStatus,
    issues: value.issues.map((issue) => readIssue(issue, label, url, status)),
  };
}

function readIssue(
  value: unknown,
  label: string,
  url: string,
  status: number,
): RecipeNutritionIssue {
  if (!isRecord(value)) {
    throw new ApiClientError(
      `${label} returned an issue that is not an object.`,
      {
        status,
        url,
      },
    );
  }
  return {
    code: readString(value.code, 'issue code', label, url, status),
    message: readString(value.message, 'issue message', label, url, status),
    ingredientId: readNullableString(
      value.ingredientId,
      'ingredientId',
      label,
      url,
      status,
    ),
    ingredientName: readNullableString(
      value.ingredientName,
      'ingredientName',
      label,
      url,
      status,
    ),
    foodId: readNullableString(value.foodId, 'foodId', label, url, status),
    nutrientCode: readNullableString(
      value.nutrientCode,
      'nutrientCode',
      label,
      url,
      status,
    ),
  };
}

function absoluteNullableFileUrl(
  requestUrl: string,
  path: string | null,
  label: string,
  status: number,
): string | null {
  if (path === null) {
    return null;
  }
  return absoluteFileUrl(requestUrl, path, label, status);
}

/**
 * Recipe photo paths are Core file routes (`/files/:id/content`).
 * The browser loads them from the API origin, which is the origin of the
 * request that returned the recipe.
 */
function absoluteFileUrl(
  requestUrl: string,
  path: string,
  label: string,
  status: number,
): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  if (!path.startsWith('/')) {
    throw new ApiClientError(
      `${label} returned a photo URL that is not a path.`,
      {
        status,
        url: requestUrl,
      },
    );
  }
  return new URL(path, new URL(requestUrl).origin).href;
}

function readUnion<T extends string>(
  value: unknown,
  allowed: readonly T[],
  field: string,
  label: string,
  url: string,
  status: number,
): T {
  if (
    typeof value === 'string' &&
    (allowed as readonly string[]).includes(value)
  ) {
    return value as T;
  }
  throw new ApiClientError(`${label} returned an invalid ${field}.`, {
    status,
    url,
  });
}

function readMinutes(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): number | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  return value;
}

function readPosition(
  value: unknown,
  label: string,
  url: string,
  status: number,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ApiClientError(`${label} returned an invalid position.`, {
      status,
      url,
    });
  }
  return value;
}

function readByteSize(
  value: unknown,
  label: string,
  url: string,
  status: number,
): number | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ApiClientError(`${label} returned an invalid photo size.`, {
      status,
      url,
    });
  }
  return value;
}

function readAmount(
  value: unknown,
  label: string,
  url: string,
  status: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new ApiClientError(`${label} returned an invalid nutrient amount.`, {
      status,
      url,
    });
  }
  return value;
}

function readStringList(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): string[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(`${label} returned ${field} that is not a list.`, {
      status,
      url,
    });
  }
  return value.map((entry) => {
    if (typeof entry !== 'string') {
      throw new ApiClientError(`${label} returned an invalid ${field} entry.`, {
        status,
        url,
      });
    }
    return entry;
  });
}

function readString(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): string {
  if (typeof value !== 'string' || value === '') {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  return value;
}

function readNullableString(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): string | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  return value;
}

function readNullableTimestamp(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  if (Number.isNaN(new Date(value).getTime())) {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  return value;
}

function readOptionalNullableString(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  return readNullableString(value, field, label, url, status);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
