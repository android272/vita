import type { AuthorizationRequest } from '@vita/contracts';
import type { ModuleManifest } from '@vita/contracts';
import { describe, expect, it } from 'vitest';
import type {
  AuthorizationDecision,
  AuthorizationDenial,
} from '../authorization/authorization-decision.js';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import type { SessionAuthorization } from '../authorization/authorization.service.js';
import type { AuthorizationService } from '../authorization/authorization.service.js';
import { MemoryInstanceModuleStore } from '../registry/memory-instance-module.store.js';
import {
  loadMonorepoModules,
  repoRootFromModule,
} from '../registry/load-modules.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import { UNIT_SYSTEM_SETTING_KEYS } from '../units/unit-system-key.js';
import { MemorySettingStore } from './memory-setting-store.js';
import { SettingCatalog } from './setting-catalog.js';
import {
  SettingScopeError,
  SettingWriteForbiddenError,
  UnitDefaultSettingError,
} from './setting-errors.js';
import type { SettingActor } from './settings.service.js';
import { SettingsService } from './settings.service.js';

const ADMIN: SettingActor = {
  userId: '11111111-1111-4111-8111-111111111111',
  instanceRole: 'ADMIN',
  activeHouseholdId: '22222222-2222-4222-8222-222222222222',
};

const MEMBER: SettingActor = {
  ...ADMIN,
  userId: '33333333-3333-4333-8333-333333333333',
  instanceRole: 'MEMBER',
};

const OTHER_HOUSEHOLD = '44444444-4444-4444-8444-444444444444';

describe('SettingsService', () => {
  it('loads shopping.restockPantry from the manifest and core.theme from Core', async () => {
    const { service } = await serviceWithRealModules();
    const restock = await service.resolve('shopping.restockPantry', ADMIN);
    expect(restock).toEqual({
      key: 'shopping.restockPantry',
      value: true,
      source: 'default',
      declaredScope: 'household',
    });
    const theme = await service.resolve('core.theme', MEMBER);
    expect(theme).toEqual({
      key: 'core.theme',
      value: 'system',
      source: 'default',
      declaredScope: 'user',
    });
  });

  it('resolves a user setting across all four scopes', async () => {
    const { service } = await serviceWithRealModules();
    await service.set('core.theme', 'dark', ADMIN, { scope: 'instance' });
    expect((await service.resolve('core.theme', ADMIN)).source).toBe(
      'instance',
    );
    await service.set('core.theme', 'light', ADMIN, { scope: 'household' });
    expect((await service.resolve('core.theme', ADMIN)).source).toBe(
      'household',
    );
    await service.set('core.theme', 'system', ADMIN, { scope: 'module' });
    expect(await service.resolve('core.theme', ADMIN)).toMatchObject({
      value: 'system',
      source: 'module',
    });
    await service.set('core.theme', 'dark', MEMBER);
    expect(await service.resolve('core.theme', MEMBER)).toMatchObject({
      value: 'dark',
      source: 'user',
    });
    expect(await service.resolve('core.theme', ADMIN)).toMatchObject({
      value: 'system',
      source: 'module',
    });
  });

  it('lets an instance admin turn shopping.restockPantry off for one household', async () => {
    const { service } = await serviceWithRealModules();
    const updated = await service.set('shopping.restockPantry', false, ADMIN);
    expect(updated).toMatchObject({
      value: false,
      source: 'household',
      declaredScope: 'household',
    });
    const other = await service.resolve('shopping.restockPantry', {
      ...ADMIN,
      activeHouseholdId: OTHER_HOUSEHOLD,
    });
    expect(other).toMatchObject({ value: true, source: 'default' });
  });

  it('rejects a member write, an unauthorized write, and a user override of restock', async () => {
    const { service, store, calls } = await serviceWithRealModules();
    await expect(
      service.set('shopping.restockPantry', false, MEMBER),
    ).rejects.toBeInstanceOf(SettingWriteForbiddenError);
    expect(
      await service.resolve('shopping.restockPantry', ADMIN),
    ).toMatchObject({ value: true, source: 'default' });

    calls.deny = {
      allowed: false,
      reason: 'not-household-member',
      message: 'An active household membership is required.',
      moduleId: 'shopping',
      permission: 'shopping:write',
    };
    await expect(
      service.set('shopping.restockPantry', false, ADMIN),
    ).rejects.toBeInstanceOf(AuthorizationDeniedError);
    calls.deny = undefined;
    expect(
      await service.resolve('shopping.restockPantry', ADMIN),
    ).toMatchObject({ value: true, source: 'default' });

    await expect(
      service.set('shopping.restockPantry', false, ADMIN, { scope: 'user' }),
    ).rejects.toBeInstanceOf(SettingScopeError);
    await store.write(
      {
        scope: 'user',
        key: 'shopping.restockPantry',
        moduleId: 'shopping',
        userId: ADMIN.userId,
        householdId: ADMIN.activeHouseholdId ?? '',
      },
      false,
    );
    expect(
      await service.resolve('shopping.restockPantry', ADMIN),
    ).toMatchObject({ value: true, source: 'default' });
    expect(calls.resources).toEqual([]);
  });

  it('rejects a user value that would change shopping visibility', async () => {
    const { service, store } = await serviceWithManifests([
      manifest('shopping', {
        key: 'shopping.visibility',
        scope: 'user',
        type: 'string',
        default: 'household',
        description: 'Must not weaken shopping visibility.',
        writePermission: 'shopping:write',
      }),
    ]);
    await expect(
      service.set('shopping.visibility', 'private', ADMIN),
    ).rejects.toThrow(
      /cannot grant a permission or change shopping visibility/,
    );
    await store.write(
      {
        scope: 'user',
        key: 'shopping.visibility',
        moduleId: 'shopping',
        userId: ADMIN.userId,
        householdId: ADMIN.activeHouseholdId ?? '',
      },
      'private',
    );
    expect(await service.resolve('shopping.visibility', ADMIN)).toEqual({
      key: 'shopping.visibility',
      value: 'household',
      source: 'default',
      declaredScope: 'user',
    });
  });

  it('rejects unit-default keys and a theme value outside system, light, and dark', async () => {
    const { service, calls } = await serviceWithRealModules();
    for (const key of UNIT_SYSTEM_SETTING_KEYS) {
      await expect(service.resolve(key, ADMIN)).rejects.toBeInstanceOf(
        UnitDefaultSettingError,
      );
    }
    expect(calls.authorize).toBe(0);
    await expect(service.set('core.theme', 'blue', ADMIN)).rejects.toThrow(
      /Theme must be system, light, or dark/,
    );
    await expect(
      service.set('shopping.restockPantry', 'no', ADMIN),
    ).rejects.toThrow(/must be a boolean/);
  });

  it('forwards the client household id and does not use it as the stored household', async () => {
    const { service, calls } = await serviceWithRealModules();
    await service.set('shopping.restockPantry', false, ADMIN, {
      clientHouseholdId: OTHER_HOUSEHOLD,
    });
    expect(calls.clientHouseholds).toEqual([OTHER_HOUSEHOLD]);
    expect(
      await service.resolve('shopping.restockPantry', ADMIN),
    ).toMatchObject({ value: false, source: 'household' });
    expect(
      await service.resolve('shopping.restockPantry', {
        ...ADMIN,
        activeHouseholdId: OTHER_HOUSEHOLD,
      }),
    ).toMatchObject({ value: true, source: 'default' });
  });
});

interface AuthCalls {
  authorize: number;
  clientHouseholds: string[];
  resources: unknown[];
  deny?: AuthorizationDenial;
}

async function serviceWithRealModules(): Promise<{
  service: SettingsService;
  store: MemorySettingStore;
  calls: AuthCalls;
}> {
  const registry = new ModuleRegistryService(new MemoryInstanceModuleStore());
  await registry.load(loadMonorepoModules(repoRootFromModule(import.meta.url)));
  return wire(registry);
}

async function serviceWithManifests(
  manifests: readonly ModuleManifest[],
): Promise<{
  service: SettingsService;
  store: MemorySettingStore;
  calls: AuthCalls;
}> {
  const registry = new ModuleRegistryService(new MemoryInstanceModuleStore());
  await registry.load(manifests);
  return wire(registry);
}

function wire(registry: ModuleRegistryService): {
  service: SettingsService;
  store: MemorySettingStore;
  calls: AuthCalls;
} {
  const store = new MemorySettingStore();
  const calls: AuthCalls = {
    authorize: 0,
    clientHouseholds: [],
    resources: [],
  };
  const service = new SettingsService(
    store,
    new SettingCatalog(registry),
    fakeAuthorization(calls),
  );
  return { service, store, calls };
}

function fakeAuthorization(calls: AuthCalls): AuthorizationService {
  const allow = (
    request: AuthorizationRequest,
    session: SessionAuthorization,
  ): Promise<AuthorizationDecision> => {
    calls.authorize += 1;
    if (session.clientHouseholdId !== undefined) {
      calls.clientHouseholds.push(session.clientHouseholdId);
    }
    if (request.resource !== undefined) {
      calls.resources.push(request.resource);
    }
    if (calls.deny !== undefined) {
      return Promise.resolve(calls.deny);
    }
    return Promise.resolve({
      allowed: true,
      request: { ...request, householdId: session.activeHouseholdId },
    });
  };
  return {
    authorize: allow,
    authorizeCoreSetting: allow,
  } as unknown as AuthorizationService;
}

function manifest(
  id: string,
  setting: ModuleManifest['settings'][number],
): ModuleManifest {
  return {
    id,
    name: id,
    description: 'Test module.',
    version: '0.1.0',
    platformVersion: '1',
    icon: 'box',
    defaultEnabled: true,
    categories: [],
    aliases: [],
    permissions: [setting.writePermission],
    defaultSensitivity: 'STANDARD',
    mandatorySensitivity: 'STANDARD',
    capabilities: [],
    accessProfiles: [],
    routes: [],
    commands: [],
    widgets: [],
    searchProviders: [],
    settings: [setting],
    events: { publishes: [], subscribes: [] },
    notifications: { events: [] },
  };
}
