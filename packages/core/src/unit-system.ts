import {
  isUnitSystem,
  type ModuleUnitSystemDetail,
  type ModuleUnitSystemSetting,
  type UnitDimensionDefaults,
  type UnitDimensionOverrides,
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
  return {
    instanceDefault,
    defaults: readDefaults(record, instanceDefault, url, status),
    modules,
  };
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
  return {
    id,
    override,
    instanceDefault,
    effective,
    defaults: readDefaults(record, instanceDefault, url, status),
    overrides: readOverrides(
      record,
      override,
      'Module unit system',
      url,
      status,
    ),
    effectiveSystems: readEffectiveSystems(
      record,
      effective,
      'Module unit system',
      url,
      status,
    ),
  };
}

function parseModuleSetting(
  value: unknown,
  url: string,
  status: number,
  label: string,
): ModuleUnitSystemSetting {
  const record = objectRecord(value, url, status, label);
  const override = readOverride(record.override, label, url, status);
  const effective = readUnitSystem(
    record.effective,
    `${label} effective`,
    url,
    status,
  );
  return {
    id: requiredId(record, label, url, status),
    override,
    effective,
    overrides: readOverrides(record, override, label, url, status),
    effectiveSystems: readEffectiveSystems(
      record,
      effective,
      label,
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

function readDefaults(
  record: Record<string, unknown>,
  fallback: UnitSystem,
  url: string,
  status: number,
): UnitDimensionDefaults {
  if (!Object.hasOwn(record, 'defaults') || record.defaults === undefined) {
    return { volume: fallback, weight: fallback, length: fallback };
  }
  const defaults = objectRecord(
    record.defaults,
    url,
    status,
    'Unit system defaults',
  );
  return {
    volume: readUnitSystem(
      defaults.volume,
      'Unit system defaults volume',
      url,
      status,
    ),
    weight: readUnitSystem(
      defaults.weight,
      'Unit system defaults weight',
      url,
      status,
    ),
    length: readUnitSystem(
      defaults.length,
      'Unit system defaults length',
      url,
      status,
    ),
  };
}

function readOverrides(
  record: Record<string, unknown>,
  fallback: UnitSystem | null,
  label: string,
  url: string,
  status: number,
): UnitDimensionOverrides {
  if (!Object.hasOwn(record, 'overrides') || record.overrides === undefined) {
    return { volume: fallback, weight: fallback, length: fallback };
  }
  const overrides = objectRecord(
    record.overrides,
    url,
    status,
    `${label} overrides`,
  );
  return {
    volume: readOverride(overrides.volume, `${label} volume`, url, status),
    weight: readOverride(overrides.weight, `${label} weight`, url, status),
    length: readOverride(overrides.length, `${label} length`, url, status),
  };
}

function readEffectiveSystems(
  record: Record<string, unknown>,
  fallback: UnitSystem,
  label: string,
  url: string,
  status: number,
): UnitDimensionDefaults {
  if (
    !Object.hasOwn(record, 'effectiveSystems') ||
    record.effectiveSystems === undefined
  ) {
    return { volume: fallback, weight: fallback, length: fallback };
  }
  const systems = objectRecord(
    record.effectiveSystems,
    url,
    status,
    `${label} effectiveSystems`,
  );
  return {
    volume: readUnitSystem(
      systems.volume,
      `${label} effective volume`,
      url,
      status,
    ),
    weight: readUnitSystem(
      systems.weight,
      `${label} effective weight`,
      url,
      status,
    ),
    length: readUnitSystem(
      systems.length,
      `${label} effective length`,
      url,
      status,
    ),
  };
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
