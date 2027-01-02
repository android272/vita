import {
  isFoodRecordSource,
  isFoodSource,
  isNutrientDisplayTier,
  type FoodRecord,
  type FoodRecordSource,
  type FoodSearchPage,
  type FoodSource,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

export function parseFoodRecord(
  value: unknown,
  url: string,
  status: number,
  label: string,
): FoodRecord {
  if (!isRecord(value)) {
    throw new ApiClientError(`${label} returned a body that is not a food.`, {
      status,
      url,
    });
  }
  const source = value.source;
  if (typeof source !== 'string' || !isFoodRecordSource(source)) {
    throw new ApiClientError(`${label} returned an unknown food source.`, {
      status,
      url,
    });
  }
  return {
    id: readString(value.id, 'id', label, url, status),
    householdId: readNullableString(
      value.householdId,
      'householdId',
      label,
      url,
      status,
    ),
    name: readString(value.name, 'name', label, url, status),
    description: readNullableString(
      value.description,
      'description',
      label,
      url,
      status,
    ),
    source,
    sourceId: readString(value.sourceId, 'sourceId', label, url, status),
    category: readNullableString(
      value.category,
      'category',
      label,
      url,
      status,
    ),
    brand: readNullableString(value.brand, 'brand', label, url, status),
    createdById: readNullableString(
      value.createdById,
      'createdById',
      label,
      url,
      status,
    ),
    nutrients: readNutrients(value.nutrients, label, url, status),
    portions: readPortions(value.portions, label, url, status),
    createdAt: readString(value.createdAt, 'createdAt', label, url, status),
    updatedAt: readString(value.updatedAt, 'updatedAt', label, url, status),
    ...(value.scientificName === undefined
      ? {}
      : {
          scientificName: readNullableString(
            value.scientificName,
            'scientificName',
            label,
            url,
            status,
          ),
        }),
    ...(value.isPackaged === undefined
      ? {}
      : { isPackaged: value.isPackaged === true }),
    ...(value.provenance === undefined
      ? {}
      : { provenance: readProvenance(value.provenance) }),
  };
}

function readProvenance(value: unknown): FoodRecord['provenance'] {
  if (value === null) {
    return null;
  }
  if (!isRecord(value)) {
    return null;
  }
  return {
    sourceCode: nullableText(value.sourceCode),
    sourceDisplayName: nullableText(value.sourceDisplayName),
    sourceRecordId: nullableText(value.sourceRecordId),
    dataset: nullableText(value.dataset),
    datasetVersion: nullableText(value.datasetVersion),
    importId: nullableText(value.importId),
    transformationVersion: nullableText(value.transformationVersion),
    transformations: value.transformations ?? null,
    attribution: nullableText(value.attribution),
    licenseName: nullableText(value.licenseName),
    licenseUrl: nullableText(value.licenseUrl),
    extraLicenseName: nullableText(value.extraLicenseName),
    extraLicenseUrl: nullableText(value.extraLicenseUrl),
    redistributionPolicy: nullableText(value.redistributionPolicy),
  };
}

function nullableText(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export function parseFoodSearchPage(
  value: unknown,
  url: string,
  status: number,
): FoodSearchPage {
  const label = 'GET /foods';
  if (!isRecord(value)) {
    throw new ApiClientError(`${label} returned a body that is not a page.`, {
      status,
      url,
    });
  }
  if (!Array.isArray(value.foods)) {
    throw new ApiClientError(`${label} returned foods that are not a list.`, {
      status,
      url,
    });
  }
  return {
    query: readString(value.query, 'query', label, url, status),
    source: readSearchSource(value.source, label, url, status),
    limit: readCount(value.limit, 'limit', label, url, status),
    offset: readCount(value.offset, 'offset', label, url, status),
    total: readCount(value.total, 'total', label, url, status),
    foods: value.foods.map((food) => parseFoodRecord(food, url, status, label)),
  };
}

function readSearchSource(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodSource | null {
  if (value === null) {
    return null;
  }
  if (typeof value !== 'string' || !isFoodSource(value)) {
    throw new ApiClientError(`${label} returned an unknown food source.`, {
      status,
      url,
    });
  }
  return value;
}

function readCount(
  value: unknown,
  field: string,
  label: string,
  url: string,
  status: number,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ApiClientError(`${label} returned an invalid ${field}.`, {
      status,
      url,
    });
  }
  return value;
}

function readNutrients(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodRecord['nutrients'] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(
      `${label} returned nutrients that are not a list.`,
      {
        status,
        url,
      },
    );
  }
  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new ApiClientError(
        `${label} returned a nutrient that is not an object.`,
        {
          status,
          url,
        },
      );
    }
    return {
      id: readString(entry.id, 'nutrient id', label, url, status),
      code: readString(entry.code, 'nutrient code', label, url, status),
      name: readString(entry.name, 'nutrient name', label, url, status),
      unit: readString(entry.unit, 'nutrient unit', label, url, status),
      amountPer100g: readString(
        entry.amountPer100g,
        'amountPer100g',
        label,
        url,
        status,
      ),
      ...readOptionalNutrientDisplay(entry),
      ...readOptionalProvenance(entry),
    };
  });
}

function readOptionalNutrientDisplay(entry: Record<string, unknown>): {
  displayTier?: FoodRecord['nutrients'][number]['displayTier'];
  parentCode?: string | null;
  displayOrder?: number;
} {
  const display: {
    displayTier?: FoodRecord['nutrients'][number]['displayTier'];
    parentCode?: string | null;
    displayOrder?: number;
  } = {};
  if (
    typeof entry.displayTier === 'string' &&
    isNutrientDisplayTier(entry.displayTier)
  ) {
    display.displayTier = entry.displayTier;
  }
  if (entry.parentCode === null || typeof entry.parentCode === 'string') {
    display.parentCode = entry.parentCode;
  }
  if (
    typeof entry.displayOrder === 'number' &&
    Number.isFinite(entry.displayOrder)
  ) {
    display.displayOrder = entry.displayOrder;
  }
  return display;
}

function readPortions(
  value: unknown,
  label: string,
  url: string,
  status: number,
): FoodRecord['portions'] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(
      `${label} returned portions that are not a list.`,
      {
        status,
        url,
      },
    );
  }
  return value.map((entry) => {
    if (!isRecord(entry)) {
      throw new ApiClientError(
        `${label} returned a portion that is not an object.`,
        {
          status,
          url,
        },
      );
    }
    return {
      id: readString(entry.id, 'portion id', label, url, status),
      description: readString(
        entry.description,
        'portion description',
        label,
        url,
        status,
      ),
      gramWeight: readString(
        entry.gramWeight,
        'gramWeight',
        label,
        url,
        status,
      ),
      volumeAmount: readNullableString(
        entry.volumeAmount,
        'volumeAmount',
        label,
        url,
        status,
      ),
      volumeUnit: readNullableString(
        entry.volumeUnit,
        'volumeUnit',
        label,
        url,
        status,
      ),
      ...readOptionalProvenance(entry),
    };
  });
}

function readOptionalProvenance(entry: Record<string, unknown>): {
  suppliedBySource?: FoodRecordSource;
  suppliedByFoodId?: string;
} {
  const provenance: {
    suppliedBySource?: FoodRecordSource;
    suppliedByFoodId?: string;
  } = {};
  if (
    typeof entry.suppliedBySource === 'string' &&
    isFoodRecordSource(entry.suppliedBySource)
  ) {
    provenance.suppliedBySource = entry.suppliedBySource;
  }
  if (
    typeof entry.suppliedByFoodId === 'string' &&
    entry.suppliedByFoodId !== ''
  ) {
    provenance.suppliedByFoodId = entry.suppliedByFoodId;
  }
  return provenance;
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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
