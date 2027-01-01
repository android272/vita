import {
  isNutritionDataSource,
  type NutritionDataSourceStatus,
  type NutritionDataSourcesResponse,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

export function parseNutritionDataSources(
  body: unknown,
  url: string,
  status: number,
): NutritionDataSourcesResponse {
  const record = requireRecord(body, url, status);
  if (!Array.isArray(record.sources)) {
    throw fail('Nutrition data sources must be an array.', url, status);
  }
  return {
    sources: record.sources.map((entry) => parseSource(entry, url, status)),
  };
}

function parseSource(
  value: unknown,
  url: string,
  status: number,
): NutritionDataSourceStatus {
  const record = requireRecord(value, url, status);
  if (
    typeof record.source !== 'string' ||
    !isNutritionDataSource(record.source)
  ) {
    throw fail('Nutrition data source is unknown.', url, status);
  }
  if (typeof record.imported !== 'boolean') {
    throw fail('Nutrition data source imported flag is missing.', url, status);
  }
  if (
    typeof record.foodCount !== 'number' ||
    !Number.isInteger(record.foodCount) ||
    record.foodCount < 0
  ) {
    throw fail('Nutrition data source food count is invalid.', url, status);
  }
  if (
    record.datasetVersion !== null &&
    typeof record.datasetVersion !== 'string'
  ) {
    throw fail(
      'Nutrition data source dataset version is invalid.',
      url,
      status,
    );
  }
  return {
    source: record.source,
    imported: record.imported,
    foodCount: record.foodCount,
    datasetVersion: record.datasetVersion,
  };
}

function requireRecord(
  value: unknown,
  url: string,
  status: number,
): { [key: string]: unknown } {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw fail(
      'Nutrition data sources returned an unexpected body.',
      url,
      status,
    );
  }
  return value as { [key: string]: unknown };
}

function fail(message: string, url: string, status: number): ApiClientError {
  return new ApiClientError(message, { status, url });
}
