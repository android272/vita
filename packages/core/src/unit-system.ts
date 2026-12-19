import {
  isUnitSystem,
  type ModuleUnitSystemDetail,
  type ModuleUnitSystemSetting,
  type UnitSystem,
  type UnitSystemSettings,
} from '@vita/types';
import { ApiClientError } from './api-error.js';

export function parseUnitSystemSettings(
  value: unknown,
  url: string,
  status: number,
): UnitSystemSettings {
  const record = objectRecord(value, url, status, 'Unit system settings');
  const instanceDefault = readUnitSystem(
    record.instanceDefault,
    'Unit system settings instanceDefault',
    url,
    status,
  );
  if (!Array.isArray(record.modules)) {
    throw new ApiClientError('Unit system settings modules must be a list.', {
      status,
      url,
    });
  }
  const modules: ModuleUnitSystemSetting[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < record.modules.length; index += 1) {
    const module = parseModuleSetting(
      record.modules[index],
      url,
      status,
      `Unit system module ${index}`,
    );
    if (seen.has(module.id)) {
      throw new ApiClientError(
        `Unit system settings listed "${module.id}" more than once.`,
        { status, url },
      );
    }
    seen.add(module.id);
    modules.push(module);
  }
  return { instanceDefault, modules };
}

export function parseModuleUnitSystem(
  value: unknown,
  url: string,
  status: number,
  expectedId: string,
): ModuleUnitSystemDetail {
  const record = objectRecord(value, url, status, 'Module unit system');
  const id = requiredId(record, 'Module unit system', url, status);
  if (id !== expectedId) {
    throw new ApiClientError(
      `Module unit system returned "${id}" instead of "${expectedId}".`,
      { status, url },
    );
  }
  const override = readOverride(
    record.override,
    'Module unit system',
    url,
    status,
  );
  const instanceDefault = readUnitSystem(
    record.instanceDefault,
    'Module unit system instanceDefault',
    url,
    status,
  );
  const effective = readUnitSystem(
    record.effective,
    'Module unit system effective',
    url,
    status,
  );
  return { id, override, instanceDefault, effective };
}

function parseModuleSetting(
  value: unknown,
  url: string,
  status: number,
  label: string,
): ModuleUnitSystemSetting {
  const record = objectRecord(value, url, status, label);
  return {
    id: requiredId(record, label, url, status),
    override: readOverride(record.override, label, url, status),
    effective: readUnitSystem(
      record.effective,
      `${label} effective`,
      url,
      status,
    ),
  };
}

function requiredId(
  record: Record<string, unknown>,
  label: string,
  url: string,
  status: number,
): string {
  const id = record.id;
  if (typeof id !== 'string' || id.trim() === '') {
    throw new ApiClientError(`${label} id must be a non-empty string.`, {
      status,
      url,
    });
  }
  return id;
}

function readOverride(
  value: unknown,
  label: string,
  url: string,
  status: number,
): UnitSystem | null {
  if (value === null) {
    return null;
  }
  return readUnitSystem(value, `${label} override`, url, status);
}

function readUnitSystem(
  value: unknown,
  label: string,
  url: string,
  status: number,
): UnitSystem {
  if (typeof value === 'string' && isUnitSystem(value)) {
    return value;
  }
  throw new ApiClientError(`${label} must be IMPERIAL or METRIC.`, {
    status,
    url,
  });
}

function objectRecord(
  value: unknown,
  url: string,
  status: number,
  label: string,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiClientError(`${label} must be an object.`, { status, url });
  }
  return value as Record<string, unknown>;
}
