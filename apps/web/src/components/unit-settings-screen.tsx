'use client';

import {
  isAbortError,
  type ModuleSummary,
  type ModuleUnitSystemSetting,
  type UnitDimensionDefaults,
  type UnitDimensionOverrides,
  type UnitSystem,
  type UnitSystemSettings,
} from '@vita/core';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  SectionHeader,
  Select,
  type SelectOption,
} from '@vita/ui';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { apiErrorMessage } from '../lib/api-error-message';
import { usePageTitle } from '../lib/page-title';
import {
  INHERIT_INSTANCE_DEFAULT,
  PREVIEW_EXAMPLES,
  UNIT_DIMENSIONS,
  applyModuleDetail,
  dimensionLabel,
  exampleConversion,
  instanceDimensionInput,
  moduleDimensionInput,
  readUnitSystem,
  systemLabel,
  withInstanceDimension,
  withInstancePreset,
  withModuleDimension,
  type UnitDimension,
} from '../lib/unit-settings';
import { FormAlert } from './form-controls';
import { useModules } from './modules-context';
import { SettingsFrame } from './settings-frame';
import { useSession } from './vita-context';

const DEFAULT_OPTIONS: readonly SelectOption[] = [
  { value: 'IMPERIAL', label: 'Imperial' },
  { value: 'METRIC', label: 'Metric' },
];

const OVERRIDE_OPTIONS: readonly SelectOption[] = [
  { value: INHERIT_INSTANCE_DEFAULT, label: 'Inherit instance default' },
  { value: 'IMPERIAL', label: 'Imperial' },
  { value: 'METRIC', label: 'Metric' },
];

export function UnitSettingsScreen(): ReactElement {
  usePageTitle('Units');
  const { client, profile } = useSession();
  const { modules } = useModules();
  const admin = profile.user.role === 'ADMIN';
  const requestRef = useRef(0);
  const [settings, setSettings] = useState<UnitSystemSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;

    async function loadUnitSettings(): Promise<void> {
      setLoading(true);
      setLoadError(null);
      try {
        const next = await client.getUnitSystem(signal);
        if (signal.aborted) {
          return;
        }
        setSettings(next);
        setLoadError(null);
      } catch (error: unknown) {
        if (signal.aborted || isAbortError(error)) {
          return;
        }
        setLoadError(apiErrorMessage(error, 'Could not load unit systems.'));
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    }

    void loadUnitSettings();
    return () => {
      controller.abort();
    };
  }, [attempt, client]);

  async function persist(
    previous: UnitSystemSettings,
    next: UnitSystemSettings,
    send: () => Promise<UnitSystemSettings>,
  ): Promise<void> {
    const request = requestRef.current + 1;
    requestRef.current = request;
    setSettings(next);
    setActionError(null);
    setSaving(true);
    try {
      const saved = await send();
      if (requestRef.current !== request) {
        return;
      }
      setSettings(saved);
    } catch (error: unknown) {
      if (requestRef.current !== request || isAbortError(error)) {
        return;
      }
      setSettings(previous);
      setActionError(apiErrorMessage(error, 'Could not save unit systems.'));
    } finally {
      if (requestRef.current === request) {
        setSaving(false);
      }
    }
  }

  function changePreset(system: UnitSystem): void {
    if (settings === null || !admin) {
      return;
    }
    const next = withInstancePreset(settings, system);
    void persist(settings, next, () =>
      client.setInstanceUnitDefaults({ unitSystem: system }),
    );
  }

  function changeDefault(dimension: UnitDimension, value: string): void {
    if (settings === null || !admin) {
      return;
    }
    const system = readUnitSystem(value);
    if (system === null) {
      setActionError('Unit system must be Imperial or Metric.');
      return;
    }
    const next = withInstanceDimension(settings, dimension, system);
    void persist(settings, next, () =>
      client.setInstanceUnitDefaults(instanceDimensionInput(dimension, system)),
    );
  }

  function changeOverride(
    moduleId: string,
    dimension: UnitDimension,
    value: string,
  ): void {
    if (settings === null || !admin) {
      return;
    }
    const system =
      value === INHERIT_INSTANCE_DEFAULT ? null : readUnitSystem(value);
    if (value !== INHERIT_INSTANCE_DEFAULT && system === null) {
      setActionError('Choose Imperial, Metric, or Inherit instance default.');
      return;
    }
    const next = withModuleDimension(settings, moduleId, dimension, system);
    void persist(settings, next, async () => {
      const detail = await client.setModuleUnitDefaults(
        moduleId,
        moduleDimensionInput(dimension, system),
      );
      return applyModuleDetail(next, detail);
    });
  }

  let body: ReactElement;
  if (settings === null && loading) {
    body = <LoadingState label="Loading unit systems" />;
  } else if (settings === null) {
    body = (
      <ErrorState
        title="Could not load unit systems"
        message={loadError ?? 'Could not load unit systems.'}
        onRetry={() => {
          setAttempt((current) => current + 1);
        }}
      />
    );
  } else {
    const allSame = sharedDefault(settings.defaults);
    body = (
      <>
        <FormAlert message={actionError} />
        <section className="flex flex-col gap-4">
          <SectionHeader
            title="Instance defaults"
            description="Volume, weight, and length each use Imperial or Metric. A preset sets all three."
          />
          <fieldset
            aria-busy={saving ? true : undefined}
            className="flex flex-col gap-4 border-0 p-0"
          >
            <legend className="sr-only">Instance defaults</legend>
            {admin ? (
              <>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant={allSame === 'IMPERIAL' ? 'primary' : 'secondary'}
                    aria-pressed={allSame === 'IMPERIAL'}
                    onClick={() => {
                      changePreset('IMPERIAL');
                    }}
                  >
                    {presetLabel('IMPERIAL', allSame === 'IMPERIAL')}
                  </Button>
                  <Button
                    variant={allSame === 'METRIC' ? 'primary' : 'secondary'}
                    aria-pressed={allSame === 'METRIC'}
                    onClick={() => {
                      changePreset('METRIC');
                    }}
                  >
                    {presetLabel('METRIC', allSame === 'METRIC')}
                  </Button>
                </div>
                {UNIT_DIMENSIONS.map((dimension) => (
                  <Select
                    key={dimension}
                    id={`default-${dimension}`}
                    label={dimensionLabel(dimension)}
                    value={settings.defaults[dimension]}
                    options={DEFAULT_OPTIONS}
                    onChange={(value) => {
                      changeDefault(dimension, value);
                    }}
                  />
                ))}
              </>
            ) : (
              <DimensionValues values={settings.defaults} />
            )}
          </fieldset>
        </section>
        <section className="flex flex-col gap-3">
          <SectionHeader
            title="Example conversions"
            description="A kitchen quantity in each dimension, shown with the instance defaults. It updates as those defaults change."
          />
          <ul
            aria-label="Example conversions"
            aria-live="polite"
            className="flex flex-col gap-2"
          >
            {PREVIEW_EXAMPLES.map((example) => (
              <li key={example.dimension} className="text-base text-foreground">
                <span className="font-medium">{example.label}. </span>
                <span>
                  {exampleConversion(
                    settings.defaults[example.dimension],
                    example,
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <section className="flex flex-col gap-4">
          <SectionHeader
            title="Module overrides"
            description="A module can use a different system for one dimension. Inherit instance default follows the instance setting for that dimension."
          />
          {settings.modules.length === 0 ? (
            <EmptyState
              title="No modules"
              message="Registered modules appear here."
            />
          ) : (
            settings.modules.map((module) => (
              <ModuleUnits
                key={module.id}
                module={module}
                summary={findModule(modules, module.id)}
                admin={admin}
                onChange={(dimension, value) => {
                  changeOverride(module.id, dimension, value);
                }}
              />
            ))
          )}
        </section>
      </>
    );
  }

  return <SettingsFrame section="units">{body}</SettingsFrame>;
}

function ModuleUnits({
  module,
  summary,
  admin,
  onChange,
}: {
  module: ModuleUnitSystemSetting;
  summary: ModuleSummary | null;
  admin: boolean;
  onChange: (dimension: UnitDimension, value: string) => void;
}): ReactElement {
  const name = summary?.name ?? module.id;
  return (
    <Card title={name}>
      {summary !== null && !summary.enabled ? (
        <p className="mb-3 text-sm text-muted">Turned off for the household.</p>
      ) : null}
      {admin ? (
        <div className="flex flex-col gap-4">
          {UNIT_DIMENSIONS.map((dimension) => {
            const override = module.overrides[dimension];
            const effective = module.effectiveSystems[dimension];
            return (
              <Select
                key={dimension}
                id={`${module.id}-${dimension}`}
                label={dimensionLabel(dimension)}
                value={override ?? INHERIT_INSTANCE_DEFAULT}
                options={OVERRIDE_OPTIONS}
                description={overrideDescription(override, effective)}
                onChange={(value) => {
                  onChange(dimension, value);
                }}
              />
            );
          })}
        </div>
      ) : (
        <DimensionValues
          values={module.effectiveSystems}
          overrides={module.overrides}
        />
      )}
    </Card>
  );
}

function DimensionValues({
  values,
  overrides,
}: {
  values: UnitDimensionDefaults;
  overrides?: UnitDimensionOverrides;
}): ReactElement {
  return (
    <dl className="flex flex-col gap-3">
      {UNIT_DIMENSIONS.map((dimension) => {
        const detail = valueDetail(overrides, dimension);
        return (
          <div key={dimension} className="flex flex-col gap-1">
            <dt className="text-sm font-medium text-foreground">
              {dimensionLabel(dimension)}
            </dt>
            <dd className="text-base text-foreground">
              {systemLabel(values[dimension])}
              {detail === null ? null : (
                <span className="text-muted"> · {detail}</span>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function valueDetail(
  overrides: UnitDimensionOverrides | undefined,
  dimension: UnitDimension,
): string | null {
  if (overrides === undefined) {
    return null;
  }
  if (overrides[dimension] === null) {
    return 'Inherited from the instance default';
  }
  return 'Set for this module';
}

function overrideDescription(
  override: UnitSystem | null,
  effective: UnitSystem,
): string {
  if (override === null) {
    return `Uses ${systemLabel(effective)} from the instance default.`;
  }
  return 'Set for this module.';
}

function presetLabel(system: UnitSystem, selected: boolean): string {
  const name =
    system === 'IMPERIAL' ? 'Set all to Imperial' : 'Set all to Metric';
  return selected ? `${name}, selected` : name;
}

function sharedDefault(defaults: UnitDimensionDefaults): UnitSystem | null {
  if (
    defaults.volume === defaults.weight &&
    defaults.weight === defaults.length
  ) {
    return defaults.volume;
  }
  return null;
}

function findModule(
  modules: readonly ModuleSummary[] | null,
  id: string,
): ModuleSummary | null {
  return modules?.find((module) => module.id === id) ?? null;
}
