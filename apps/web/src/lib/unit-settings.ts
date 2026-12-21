import type {
  InstanceUnitSystemInput,
  ModuleUnitSystemDetail,
  ModuleUnitSystemInput,
  ModuleUnitSystemSetting,
  UnitDimensionDefaults,
  UnitDimensionOverrides,
  UnitSystem,
  UnitSystemSettings,
} from '@vita/core';
import { displayQuantity, formatQuantity, type UnitId } from '@vita/units';

export const UNIT_DIMENSIONS = ['volume', 'weight', 'length'] as const;

export type UnitDimension = (typeof UNIT_DIMENSIONS)[number];

/** Select value that clears one module dimension. */
export const INHERIT_INSTANCE_DEFAULT = 'inherit';

const DIMENSION_LABELS: Record<UnitDimension, string> = {
  volume: 'Volume',
  weight: 'Weight',
  length: 'Length',
};

/**
 * Fixed kitchen quantities. Imperial display keeps the source unit, and
 * metric display converts it, so the preview changes when a default changes.
 */
export const PREVIEW_EXAMPLES: readonly PreviewExample[] = [
  {
    dimension: 'volume',
    label: 'Volume',
    sourceLabel: '1 cup',
    amount: 1,
    unit: 'cup',
  },
  {
    dimension: 'weight',
    label: 'Weight',
    sourceLabel: '1 lb',
    amount: 1,
    unit: 'lb',
  },
  {
    dimension: 'length',
    label: 'Length',
    sourceLabel: '1 ft',
    amount: 1,
    unit: 'ft',
  },
];

export interface PreviewExample {
  dimension: UnitDimension;
  label: string;
  sourceLabel: string;
  amount: number;
  unit: UnitId;
}

export function dimensionLabel(dimension: UnitDimension): string {
  return DIMENSION_LABELS[dimension];
}

export function systemLabel(system: UnitSystem): string {
  if (system === 'IMPERIAL') {
    return 'Imperial';
  }
  return 'Metric';
}

export function readUnitSystem(value: string): UnitSystem | null {
  if (value === 'IMPERIAL' || value === 'METRIC') {
    return value;
  }
  return null;
}

/** How `sourceLabel` displays in `system`. */
export function exampleConversion(
  system: UnitSystem,
  example: PreviewExample,
): string {
  const displayed = displayQuantity(
    { amount: example.amount, unit: example.unit },
    system,
  );
  return `${example.sourceLabel} displays as ${formatQuantity(displayed)}`;
}

export function instanceDimensionInput(
  dimension: UnitDimension,
  system: UnitSystem,
): InstanceUnitSystemInput {
  switch (dimension) {
    case 'volume':
      return { volumeUnitSystem: system };
    case 'weight':
      return { weightUnitSystem: system };
    case 'length':
      return { lengthUnitSystem: system };
    default: {
      const unexpected: never = dimension;
      throw new Error(`Unknown unit dimension ${String(unexpected)}.`);
    }
  }
}

export function moduleDimensionInput(
  dimension: UnitDimension,
  system: UnitSystem | null,
): ModuleUnitSystemInput {
  switch (dimension) {
    case 'volume':
      return { volumeUnitSystem: system };
    case 'weight':
      return { weightUnitSystem: system };
    case 'length':
      return { lengthUnitSystem: system };
    default: {
      const unexpected: never = dimension;
      throw new Error(`Unknown unit dimension ${String(unexpected)}.`);
    }
  }
}

export function withInstancePreset(
  current: UnitSystemSettings,
  system: UnitSystem,
): UnitSystemSettings {
  return withInstanceDefaults(current, {
    volume: system,
    weight: system,
    length: system,
  });
}

export function withInstanceDimension(
  current: UnitSystemSettings,
  dimension: UnitDimension,
  system: UnitSystem,
): UnitSystemSettings {
  return withInstanceDefaults(current, {
    ...current.defaults,
    [dimension]: system,
  });
}

export function withInstanceDefaults(
  current: UnitSystemSettings,
  defaults: UnitDimensionDefaults,
): UnitSystemSettings {
  return {
    instanceDefault: defaults.volume,
    defaults,
    modules: current.modules.map((module) =>
      withEffective(module, module.overrides, defaults),
    ),
  };
}

export function withModuleDimension(
  current: UnitSystemSettings,
  moduleId: string,
  dimension: UnitDimension,
  system: UnitSystem | null,
): UnitSystemSettings {
  return {
    ...current,
    modules: current.modules.map((module) => {
      if (module.id !== moduleId) {
        return module;
      }
      return withEffective(
        module,
        { ...module.overrides, [dimension]: system },
        current.defaults,
      );
    }),
  };
}

export function applyModuleDetail(
  current: UnitSystemSettings,
  detail: ModuleUnitSystemDetail,
): UnitSystemSettings {
  const nextModule: ModuleUnitSystemSetting = {
    id: detail.id,
    override: detail.override,
    effective: detail.effective,
    overrides: detail.overrides,
    effectiveSystems: detail.effectiveSystems,
  };
  const modules = current.modules.some((module) => module.id === detail.id)
    ? current.modules.map((module) =>
        module.id === detail.id ? nextModule : module,
      )
    : [...current.modules, nextModule];
  return {
    instanceDefault: detail.instanceDefault,
    defaults: detail.defaults,
    modules,
  };
}

function withEffective(
  module: ModuleUnitSystemSetting,
  overrides: UnitDimensionOverrides,
  defaults: UnitDimensionDefaults,
): ModuleUnitSystemSetting {
  const effectiveSystems: UnitDimensionDefaults = {
    volume: overrides.volume ?? defaults.volume,
    weight: overrides.weight ?? defaults.weight,
    length: overrides.length ?? defaults.length,
  };
  return {
    id: module.id,
    overrides,
    effectiveSystems,
    effective: effectiveSystems.volume,
    override: sharedOverride(overrides),
  };
}

function sharedOverride(overrides: UnitDimensionOverrides): UnitSystem | null {
  const { volume, weight, length } = overrides;
  if (volume !== null && volume === weight && weight === length) {
    return volume;
  }
  return null;
}
