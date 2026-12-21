import { isJsonValue } from '@vita/contracts';
import { readClientHouseholdId } from '../authorization/client-household.js';
import { isRecord, unknownKeys } from '../platform/platform-http.js';
import { WidgetInputError } from './widget-errors.js';
import type { WidgetDataRequest } from './widget-service.js';

const DATA_KEYS = ['config', 'configVersion', 'householdId'] as const;

export function parseWidgetData(body: unknown): WidgetDataRequest {
  if (body === undefined || body === null) {
    return {
      config: undefined,
      configVersion: undefined,
      configProvided: false,
    };
  }
  if (!isRecord(body)) {
    throw new WidgetInputError('Widget data must be a JSON object.');
  }
  const extras = unknownKeys(body, DATA_KEYS);
  if (extras.length > 0) {
    throw new WidgetInputError(
      `Widget data includes fields outside the request: ${extras.join(', ')}.`,
    );
  }
  const provided =
    Object.hasOwn(body, 'config') || Object.hasOwn(body, 'configVersion');
  if (provided && Object.hasOwn(body, 'config')) {
    if (
      !isJsonValue(body.config) ||
      body.config === null ||
      Array.isArray(body.config)
    ) {
      throw new WidgetInputError('Widget config must be a JSON object.');
    }
  }
  if (provided && Object.hasOwn(body, 'configVersion')) {
    if (
      typeof body.configVersion !== 'number' ||
      !Number.isInteger(body.configVersion)
    ) {
      throw new WidgetInputError('Widget configVersion must be an integer.');
    }
  }
  const claim = readClientHouseholdId(body);
  return {
    config: body.config,
    configVersion: body.configVersion,
    configProvided: provided,
    ...(claim.supplied ? { clientHouseholdId: claim.householdId } : {}),
  };
}
