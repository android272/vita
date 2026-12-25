import {
  Inject,
  Injectable,
  Logger,
  Optional,
  type OnModuleInit,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import type { ModuleManifest, SettingsContract } from '@vita/contracts';
import type { ModuleSummary } from '@vita/types';
import {
  InvalidUnitSystemError,
  isUnitSystem,
  type UnitSystem,
} from '@vita/units';
import {
  INSTANCE_MODULE_STORE,
  type InstanceModuleStore,
  type ModuleDimensionOverrides,
  type StoredInstanceModule,
} from './instance-module.store.js';
import { loadMonorepoModules, repoRootFromModule } from './load-modules.js';
import {
  InstanceModuleAlreadyExistsError,
  ModuleNotRegisteredError,
  ModuleDisabledError,
  ModuleRegistryUnavailableError,
} from './module-errors.js';
import { parseModuleManifest } from './module-manifest.js';

export type { ModuleSummary };

/** One setting declared by a module manifest. */
export interface ManifestSettingDeclaration {
  moduleId: string;
  setting: SettingsContract;
}

export interface ModuleUnitSystemState {
  id: string;
  unitSystem: UnitSystem | null;
  volumeUnitSystem: UnitSystem | null;
  weightUnitSystem: UnitSystem | null;
  lengthUnitSystem: UnitSystem | null;
}

@Injectable()
export class ModuleRegistryService implements OnModuleInit {
  private readonly logger = new Logger(ModuleRegistryService.name);
  private readonly manifests = new Map<string, ModuleManifest>();
  private loaded = false;
  private syncError: ModuleRegistryUnavailableError | undefined;

  constructor(
    @Inject(INSTANCE_MODULE_STORE)
    private readonly store: InstanceModuleStore,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async onModuleInit(): Promise<void> {
    const manifests = loadMonorepoModules(repoRootFromModule(import.meta.url));
    this.installManifests(manifests);
    try {
      await this.ensureStored();
    } catch (error: unknown) {
      this.syncError = new ModuleRegistryUnavailableError(error);
      this.logger.error(this.syncError.message);
      return;
    }
    this.syncError = undefined;
    const ids = this.sortedManifests()
      .map((manifest) => manifest.id)
      .join(', ');
    this.logger.log(`Loaded modules: ${ids}.`);
  }

  /** Replace the in-memory catalog and insert rows that are not stored yet. */
  async load(manifests: readonly ModuleManifest[]): Promise<void> {
    this.installManifests(manifests);
    await this.ensureStored();
    this.syncError = undefined;
  }

  /**
   * Add one module that was not in the catalog loaded at startup.
   * An existing row is kept. A missing row uses the manifest `defaultEnabled`.
   */
  async register(manifest: ModuleManifest): Promise<ModuleSummary> {
    this.assertReady();
    const parsed = parseModuleManifest(manifest, manifest.id);
    if (this.manifests.has(parsed.id)) {
      throw new Error(`Module ${parsed.id} is already registered.`);
    }

    const existing = await this.readOne(parsed.id);
    const enabled = existing?.enabled ?? parsed.defaultEnabled;
    if (existing === null) {
      await this.insertDefault(parsed.id, enabled);
    }
    this.manifests.set(parsed.id, parsed);
    return this.toSummary(parsed, enabled);
  }

  /** Settings copied from the loaded manifests. Duplicate keys are not merged. */
  manifestSettings(): ManifestSettingDeclaration[] {
    this.assertReady();
    const settings: ManifestSettingDeclaration[] = [];
    for (const manifest of this.sortedManifests()) {
      for (const setting of manifest.settings) {
        settings.push({
          moduleId: manifest.id,
          setting: {
            key: setting.key,
            scope: setting.scope,
            type: setting.type,
            default: setting.default,
            description: setting.description,
            writePermission: setting.writePermission,
          },
        });
      }
    }
    return settings;
  }

  async list(): Promise<ModuleSummary[]> {
    this.assertReady();
    const stored = await this.readAll();
    const enabledById = new Map(
      stored.map((row) => [row.moduleId, row.enabled]),
    );
    const summaries: ModuleSummary[] = [];
    for (const manifest of this.sortedManifests()) {
      const enabled = enabledById.get(manifest.id);
      if (enabled === undefined) {
        throw new ModuleRegistryUnavailableError(
          new Error(
            `Enabled state for module ${manifest.id} is missing from the database.`,
          ),
        );
      }
      summaries.push(this.toSummary(manifest, enabled));
    }
    return summaries;
  }

  async setEnabled(
    moduleId: string,
    enabled: boolean,
    actorUserId?: string,
  ): Promise<ModuleSummary> {
    this.assertReady();
    const manifest = this.manifests.get(moduleId);
    if (manifest === undefined) {
      throw new ModuleNotRegisteredError(moduleId);
    }

    const existing = await this.readOne(moduleId);
    try {
      if (existing === null) {
        await this.store.insert(moduleId, enabled);
      } else if (existing.enabled !== enabled) {
        await this.store.updateEnabled(moduleId, enabled);
      }
    } catch (error: unknown) {
      if (
        existing === null &&
        error instanceof InstanceModuleAlreadyExistsError
      ) {
        try {
          await this.store.updateEnabled(moduleId, enabled);
        } catch (updateError: unknown) {
          throw this.asUnavailable(updateError);
        }
      } else {
        throw this.asUnavailable(error);
      }
    }
    if (this.audit !== undefined && actorUserId !== undefined) {
      await this.audit.record({
        actor: { userId: actorUserId, kind: 'USER' },
        action: 'ADMIN_ACTION',
        resourceType: 'module',
        resourceId: moduleId,
        moduleId: 'core',
        context: 'ADMIN',
        metadata: { adminAction: 'set_module_enabled', enabled },
      });
    }
    return this.toSummary(manifest, enabled);
  }

  async listUnitSystems(): Promise<ModuleUnitSystemState[]> {
    this.assertReady();
    const stored = await this.readAll();
    const byId = new Map(stored.map((row) => [row.moduleId, row]));
    const systems: ModuleUnitSystemState[] = [];
    for (const manifest of this.sortedManifests()) {
      const row = byId.get(manifest.id);
      if (row === undefined) {
        throw new ModuleRegistryUnavailableError(
          new Error(
            `Enabled state for module ${manifest.id} is missing from the database.`,
          ),
        );
      }
      systems.push(toUnitState(manifest.id, row));
    }
    return systems;
  }

  async getUnitSystem(moduleId: string): Promise<UnitSystem | null> {
    this.assertReady();
    if (!this.manifests.has(moduleId)) {
      throw new ModuleNotRegisteredError(moduleId);
    }
    const stored = await this.readOne(moduleId);
    if (stored === null) {
      throw new ModuleRegistryUnavailableError(
        new Error(
          `Enabled state for module ${moduleId} is missing from the database.`,
        ),
      );
    }
    return requireStoredUnitSystem(stored.unitSystem);
  }

  async getModuleUnitSystems(moduleId: string): Promise<ModuleUnitSystemState> {
    this.assertReady();
    if (!this.manifests.has(moduleId)) {
      throw new ModuleNotRegisteredError(moduleId);
    }
    const stored = await this.readOne(moduleId);
    if (stored === null) {
      throw new ModuleRegistryUnavailableError(
        new Error(
          `Enabled state for module ${moduleId} is missing from the database.`,
        ),
      );
    }
    return toUnitState(moduleId, stored);
  }

  async setUnitSystem(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<{ id: string; unitSystem: UnitSystem | null }> {
    this.assertReady();
    if (!this.manifests.has(moduleId)) {
      throw new ModuleNotRegisteredError(moduleId);
    }
    if (unitSystem !== null && !isUnitSystem(unitSystem)) {
      throw new InvalidUnitSystemError(
        typeof unitSystem === 'string' ? unitSystem : '',
      );
    }

    const existing = await this.readOne(moduleId);
    if (existing === null) {
      throw new ModuleRegistryUnavailableError(
        new Error(
          `Enabled state for module ${moduleId} is missing from the database.`,
        ),
      );
    }
    const current = toUnitState(moduleId, existing);
    if (
      current.volumeUnitSystem === unitSystem &&
      current.weightUnitSystem === unitSystem &&
      current.lengthUnitSystem === unitSystem
    ) {
      return { id: moduleId, unitSystem };
    }

    try {
      const updated = await this.store.updateUnitSystem(moduleId, unitSystem);
      return {
        id: moduleId,
        unitSystem: requireStoredUnitSystem(updated.unitSystem),
      };
    } catch (error: unknown) {
      throw this.asUnavailable(error);
    }
  }

  async setDimensionUnitSystems(
    moduleId: string,
    overrides: ModuleDimensionOverrides,
  ): Promise<ModuleUnitSystemState> {
    this.assertReady();
    if (!this.manifests.has(moduleId)) {
      throw new ModuleNotRegisteredError(moduleId);
    }
    assertNullableUnitSystem(overrides.volumeUnitSystem);
    assertNullableUnitSystem(overrides.weightUnitSystem);
    assertNullableUnitSystem(overrides.lengthUnitSystem);

    const existing = await this.readOne(moduleId);
    if (existing === null) {
      throw new ModuleRegistryUnavailableError(
        new Error(
          `Enabled state for module ${moduleId} is missing from the database.`,
        ),
      );
    }
    const current = toUnitState(moduleId, existing);
    if (
      current.volumeUnitSystem === overrides.volumeUnitSystem &&
      current.weightUnitSystem === overrides.weightUnitSystem &&
      current.lengthUnitSystem === overrides.lengthUnitSystem
    ) {
      return current;
    }

    try {
      const updated = await this.store.updateDimensionUnitSystems(
        moduleId,
        overrides,
      );
      return toUnitState(moduleId, updated);
    } catch (error: unknown) {
      throw this.asUnavailable(error);
    }
  }

  async requireEnabled(moduleId: string): Promise<void> {
    const summary = await this.get(moduleId);
    if (!summary.enabled) {
      throw new ModuleDisabledError(moduleId);
    }
  }

  /** Parsed manifest, including default and mandatory sensitivity. */
  manifestOf(moduleId: string): ModuleManifest {
    this.assertReady();
    const manifest = this.manifests.get(moduleId);
    if (manifest === undefined) {
      throw new ModuleNotRegisteredError(moduleId);
    }
    return manifest;
  }

  async get(moduleId: string): Promise<ModuleSummary> {
    this.assertReady();
    const manifest = this.manifests.get(moduleId);
    if (manifest === undefined) {
      throw new ModuleNotRegisteredError(moduleId);
    }
    const stored = await this.readOne(moduleId);
    if (stored === null) {
      throw new ModuleRegistryUnavailableError(
        new Error(
          `Enabled state for module ${moduleId} is missing from the database.`,
        ),
      );
    }
    return this.toSummary(manifest, stored.enabled);
  }

  private installManifests(manifests: readonly ModuleManifest[]): void {
    const next = new Map<string, ModuleManifest>();
    for (const input of manifests) {
      const manifest = parseModuleManifest(input, input.id);
      if (next.has(manifest.id)) {
        throw new Error(`Module ${manifest.id} is already registered.`);
      }
      next.set(manifest.id, manifest);
    }
    this.manifests.clear();
    for (const [id, manifest] of next) {
      this.manifests.set(id, manifest);
    }
    this.loaded = true;
  }

  private async ensureStored(): Promise<void> {
    const existing = await this.store.list();
    this.noteUnregisteredRows(existing);
    const known = new Set(existing.map((row) => row.moduleId));
    for (const manifest of this.sortedManifests()) {
      if (known.has(manifest.id)) {
        continue;
      }
      await this.insertDefault(manifest.id, manifest.defaultEnabled);
    }
  }

  private async insertDefault(
    moduleId: string,
    enabled: boolean,
  ): Promise<void> {
    try {
      await this.store.insert(moduleId, enabled);
    } catch (error: unknown) {
      if (error instanceof InstanceModuleAlreadyExistsError) {
        return;
      }
      throw error;
    }
  }

  private noteUnregisteredRows(rows: readonly StoredInstanceModule[]): void {
    const leftovers = rows
      .map((row) => row.moduleId)
      .filter((moduleId) => !this.manifests.has(moduleId))
      .sort((left, right) => left.localeCompare(right));
    if (leftovers.length === 0) {
      return;
    }
    this.logger.warn(
      `Ignoring enabled state for unregistered modules: ${leftovers.join(', ')}.`,
    );
  }

  private async readAll(): Promise<StoredInstanceModule[]> {
    try {
      return await this.store.list();
    } catch (error: unknown) {
      throw this.asUnavailable(error);
    }
  }

  private async readOne(
    moduleId: string,
  ): Promise<StoredInstanceModule | null> {
    try {
      return await this.store.findByModuleId(moduleId);
    } catch (error: unknown) {
      throw this.asUnavailable(error);
    }
  }

  private asUnavailable(error: unknown): ModuleRegistryUnavailableError {
    if (error instanceof ModuleRegistryUnavailableError) {
      return error;
    }
    return new ModuleRegistryUnavailableError(error);
  }

  private assertReady(): void {
    if (!this.loaded) {
      throw new Error('Module registry has not loaded.');
    }
    if (this.syncError !== undefined) {
      throw this.syncError;
    }
  }

  private sortedManifests(): ModuleManifest[] {
    return [...this.manifests.values()].sort((left, right) =>
      left.id.localeCompare(right.id),
    );
  }

  private toSummary(manifest: ModuleManifest, enabled: boolean): ModuleSummary {
    return {
      id: manifest.id,
      name: manifest.name,
      description: manifest.description,
      version: manifest.version,
      permissions: [...manifest.permissions],
      enabled,
      icon: manifest.icon,
      categories: [...manifest.categories],
      aliases: [...manifest.aliases],
      routes: manifest.routes.map((route) => ({
        id: route.id,
        path: route.path,
        label: route.label,
        aliases: [...route.aliases],
      })),
      settings: manifest.settings.map((setting) => ({
        key: setting.key,
        description: setting.description,
        scope: setting.scope,
      })),
    };
  }
}

function requireStoredUnitSystem(value: UnitSystem | null): UnitSystem | null {
  if (value === null) {
    return null;
  }
  if (isUnitSystem(value)) {
    return value;
  }
  throw new InvalidUnitSystemError(typeof value === 'string' ? value : '');
}

function assertNullableUnitSystem(value: UnitSystem | null): void {
  requireStoredUnitSystem(value);
}

function toUnitState(
  moduleId: string,
  row: StoredInstanceModule,
): ModuleUnitSystemState {
  return {
    id: moduleId,
    unitSystem: requireStoredUnitSystem(row.unitSystem),
    volumeUnitSystem: requireStoredUnitSystem(row.volumeUnitSystem),
    weightUnitSystem: requireStoredUnitSystem(row.weightUnitSystem),
    lengthUnitSystem: requireStoredUnitSystem(row.lengthUnitSystem),
  };
}
