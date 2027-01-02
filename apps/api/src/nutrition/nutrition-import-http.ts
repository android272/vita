import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  AuthorizationDeniedError,
  authorizationHttpException,
} from '../authorization/authorization-decision.js';
import { UsdaImportJobNotFoundError } from '../jobs/reference-import-job.js';
import { UsdaImportUnavailableError } from '../jobs/reference-import-job.js';
import { hasControlCharacter } from '../repository/plain-text.js';
import { NutritionImportForbiddenError } from './nutrition-import.authorizer.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import { ReferenceImportNotFoundError } from './usda-bulk-import.service.js';
import { parseCnfDatasetId, type CnfDatasetId } from './cnf/cnf-datasets.js';
import { userFacingCnfError } from './cnf/cnf-progress.js';
import { parseUsdaDatasetIds, type UsdaDatasetId } from './usda-datasets.js';
import { userFacingUsdaError } from './usda-progress.js';

const JOB_ID = /^[A-Za-z0-9_-]{1,200}$/;
const FIELDS = [
  'path',
  'datasetVersion',
  'includeBranded',
  'keepStaging',
] as const;

export interface UsdaImportHttpRequest {
  path: string;
  datasetVersion: string;
  includeBranded: boolean;
  keepStaging: boolean;
}

export class InvalidUsdaImportRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidUsdaImportRequestError';
  }
}

export class UsdaImportBusyError extends Error {
  constructor(
    message = 'A USDA import is already running. Wait until it finishes before starting another.',
  ) {
    super(message);
    this.name = 'UsdaImportBusyError';
  }
}

const SHAPE =
  'USDA import request must set path and datasetVersion. includeBranded and keepStaging are optional booleans and default to false.';

const CNF_SHAPE =
  'CNF import request must set path and datasetVersion. keepStaging is an optional boolean and defaults to false.';

export interface CnfImportHttpRequest {
  path: string;
  datasetVersion: string;
  keepStaging: boolean;
}

export function parseUsdaImportRequest(body: unknown): UsdaImportHttpRequest {
  const record = requireRecord(body, SHAPE);
  assertKnownFields(record, SHAPE);
  return {
    path: requireText(record, 'path', 'USDA import path must be a string.'),
    datasetVersion: requireText(
      record,
      'datasetVersion',
      'Dataset version must be a string.',
    ),
    includeBranded: optionalBoolean(record, 'includeBranded'),
    keepStaging: optionalBoolean(record, 'keepStaging'),
  };
}

export function parseUsdaDownloadRequest(body: unknown): {
  datasets: UsdaDatasetId[];
} {
  const record = requireRecord(
    body,
    'USDA download request must set datasets to foundation, sr_legacy, or both.',
  );
  for (const key of Object.keys(record)) {
    if (key !== 'datasets') {
      throw new InvalidUsdaImportRequestError(
        'USDA download request only accepts datasets.',
      );
    }
  }
  try {
    return { datasets: parseUsdaDatasetIds(record.datasets) };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'USDA download request must set datasets.';
    throw new InvalidUsdaImportRequestError(message);
  }
}

export function parseUsdaUploadVersion(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return 'FoodData Central uploaded zip';
  }
  if (typeof value !== 'string') {
    throw new InvalidUsdaImportRequestError(
      'Dataset version must be a string.',
    );
  }
  if (value.trim() === '' || hasControlCharacter(value)) {
    throw new InvalidUsdaImportRequestError(
      'Dataset version must be a string.',
    );
  }
  return value.trim();
}

export function parseUsdaResumeRequest(body: unknown): { path: string } {
  const record = requireRecord(
    body,
    'USDA resume request must set path to the original file or directory.',
  );
  const keys = Object.keys(record);
  for (const key of keys) {
    if (key !== 'path') {
      throw new InvalidUsdaImportRequestError(
        'USDA resume request only accepts path.',
      );
    }
  }
  return {
    path: requireText(record, 'path', 'USDA resume path must be a string.'),
  };
}

export function parseUsdaPruneRequest(body: unknown): { importId?: string } {
  if (body === undefined || body === null) {
    return {};
  }
  const record = requireRecord(
    body,
    'USDA prune request must be an object with an optional importId.',
  );
  const keys = Object.keys(record);
  for (const key of keys) {
    if (key !== 'importId') {
      throw new InvalidUsdaImportRequestError(
        'USDA prune request only accepts importId.',
      );
    }
  }
  if (!('importId' in record) || record.importId === undefined) {
    return {};
  }
  return {
    importId: requireText(record, 'importId', 'importId must be a string.'),
  };
}

export function parseCnfImportRequest(body: unknown): CnfImportHttpRequest {
  const record = requireRecord(body, CNF_SHAPE);
  for (const key of Object.keys(record)) {
    if (key !== 'path' && key !== 'datasetVersion' && key !== 'keepStaging') {
      throw new InvalidUsdaImportRequestError(CNF_SHAPE);
    }
  }
  return {
    path: requireText(record, 'path', 'CNF import path must be a string.'),
    datasetVersion: requireText(
      record,
      'datasetVersion',
      'Dataset version must be a string.',
    ),
    keepStaging: optionalBoolean(record, 'keepStaging'),
  };
}

export function parseCnfDownloadRequest(body: unknown): {
  dataset: CnfDatasetId;
} {
  if (body === undefined || body === null || body === '') {
    return { dataset: 'cnf_2026' };
  }
  const record = requireRecord(
    body,
    'CNF download request must set dataset to cnf_2026.',
  );
  for (const key of Object.keys(record)) {
    if (key !== 'dataset') {
      throw new InvalidUsdaImportRequestError(
        'CNF download request only accepts dataset.',
      );
    }
  }
  try {
    return { dataset: parseCnfDatasetId(record.dataset) };
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : 'CNF download request must set dataset.';
    throw new InvalidUsdaImportRequestError(message);
  }
}

export function parseCnfUploadVersion(value: unknown): string {
  if (value === undefined || value === null || value === '') {
    return 'Canadian Nutrient File uploaded zip';
  }
  if (typeof value !== 'string') {
    throw new InvalidUsdaImportRequestError(
      'Dataset version must be a string.',
    );
  }
  if (value.trim() === '' || hasControlCharacter(value)) {
    throw new InvalidUsdaImportRequestError(
      'Dataset version must be a string.',
    );
  }
  return value.trim();
}

export function parseCnfPruneRequest(body: unknown): { importId?: string } {
  return parseUsdaPruneRequest(body);
}

export function parseUsdaJobId(value: string): string {
  if (!JOB_ID.test(value)) {
    throw new InvalidUsdaImportRequestError(
      'USDA import job id must contain only letters, numbers, "_" and "-".',
    );
  }
  return value;
}

export function rethrowNutritionImport(error: unknown): never {
  if (error instanceof NutritionImportForbiddenError) {
    throw new ForbiddenException(error.message);
  }
  if (error instanceof AuthorizationDeniedError) {
    throw authorizationHttpException({
      allowed: false,
      reason: error.reason,
      message: error.message,
      moduleId: error.moduleId,
      permission: error.permission,
    });
  }
  if (
    error instanceof ReferenceImportNotFoundError ||
    error instanceof UsdaImportJobNotFoundError
  ) {
    throw new NotFoundException(error.message);
  }
  if (error instanceof UsdaImportUnavailableError) {
    throw new ServiceUnavailableException(error.message);
  }
  if (error instanceof UsdaImportBusyError) {
    throw new ConflictException(error.message);
  }
  if (error instanceof NutritionIngestionError) {
    const message = error.message;
    const facing = /CNF|Canadian Nutrient File|Health Canada/i.test(message)
      ? (userFacingCnfError(message) ?? 'CNF import failed.')
      : (userFacingUsdaError(message) ?? 'USDA import failed.');
    throw new BadRequestException(facing);
  }
  if (error instanceof InvalidUsdaImportRequestError) {
    throw new BadRequestException(error.message);
  }
  throw error;
}

function optionalBoolean(
  record: Record<string, unknown>,
  key: 'includeBranded' | 'keepStaging',
): boolean {
  if (!(key in record) || record[key] === undefined) {
    return false;
  }
  if (typeof record[key] !== 'boolean') {
    throw new InvalidUsdaImportRequestError(`${key} must be true or false.`);
  }
  return record[key];
}

function requireText(
  record: Record<string, unknown>,
  key: string,
  message: string,
): string {
  const value = record[key];
  if (typeof value !== 'string') {
    throw new InvalidUsdaImportRequestError(message);
  }
  if (value.trim() === '' || hasControlCharacter(value)) {
    throw new InvalidUsdaImportRequestError(message);
  }
  return value;
}

function requireRecord(
  body: unknown,
  message: string,
): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw new InvalidUsdaImportRequestError(message);
  }
  return body as Record<string, unknown>;
}

function assertKnownFields(
  record: Record<string, unknown>,
  message: string,
): void {
  for (const key of Object.keys(record)) {
    if (!FIELDS.includes(key as (typeof FIELDS)[number])) {
      throw new InvalidUsdaImportRequestError(message);
    }
  }
  if (
    typeof record.path !== 'string' ||
    typeof record.datasetVersion !== 'string'
  ) {
    throw new InvalidUsdaImportRequestError(message);
  }
}
