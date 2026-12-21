import type { ModuleSummary } from '@vita/types';
import { describe, expect, it } from 'vitest';
import {
  denyAuthorization,
  type AuthorizationDecision,
} from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationCheck,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import { ModuleNotRegisteredError } from '../registry/module-errors.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import type { WorkspaceRecordGate } from './workspace-access.js';
import {
  WorkspaceRepository,
  type WorkspaceRow,
} from './workspace.repository.js';
import { WorkspaceService } from './workspace.service.js';

const alice: AuthorizationPrincipal = {
  userId: 'alice',
  activeHouseholdId: 'home',
};
const bob: AuthorizationPrincipal = {
  userId: 'bob',
  activeHouseholdId: 'other-home',
};

const SECRET = 'alice-recipe-tab';

describe('WorkspaceService', () => {
  it('saves and restores per user and discards another user, invalid JSON, and a disabled module', async () => {
    const memory = new MemoryWorkspace();
    const service = new WorkspaceService(
      memory as unknown as WorkspaceRepository,
      authorizer((check) => {
        if (check.moduleId === 'pantry') {
          return denyAuthorization({
            reason: 'module-disabled',
            message: 'Module pantry is disabled.',
            moduleId: check.moduleId,
            permission: check.permission,
          });
        }
        if (
          check.clientHouseholdId === 'other-home' &&
          check.moduleId === 'recipes'
        ) {
          return denyAuthorization({
            reason: 'household-mismatch',
            message: 'The household does not match the active household.',
            moduleId: check.moduleId,
            permission: check.permission,
          });
        }
        return null;
      }),
      modules(),
      { inspect: () => Promise.resolve('allow') },
    );

    const saved = await service.write(alice, 'recipes', {
      schemaVersion: 1,
      destination: SECRET,
      selectedRecordId: null,
      tabs: [],
      filters: {},
      sort: null,
      scroll: null,
    });
    expect(saved).toMatchObject({
      status: 'restored',
      state: { destination: SECRET },
    });
    expect(memory.rows.get('alice:recipes')?.userId).toBe('alice');

    await expect(
      service.write(
        alice,
        'recipes',
        {
          schemaVersion: 1,
          destination: 'should-not-save',
          selectedRecordId: null,
          tabs: [],
          filters: {},
          sort: null,
          scroll: null,
        },
        'other-home',
      ),
    ).rejects.toThrow(/does not match/);
    expect(memory.rows.get('alice:recipes')?.state).toMatchObject({
      destination: SECRET,
    });

    const restored = await service.read(alice, 'recipes');
    expect(restored).toMatchObject({
      status: 'restored',
      state: { destination: SECRET },
    });

    const other = await service.read(bob, 'recipes');
    expect(other).toMatchObject({
      status: 'restored',
      state: { destination: null },
    });
    expect(JSON.stringify(other)).not.toContain(SECRET);

    memory.rows.set('alice:recipes', {
      userId: 'alice',
      moduleId: 'recipes',
      workspaceKey: 'default',
      schemaVersion: 99,
      state: {
        schemaVersion: 99,
        destination: 'unknown-version-secret',
        selectedRecordId: null,
        tabs: [],
        filters: {},
        sort: null,
        scroll: null,
      },
      updatedAt: new Date(),
    });
    const unknown = await service.read(alice, 'recipes');
    expect(unknown).toEqual({ status: 'landing', reason: 'unknown-version' });
    expect(JSON.stringify(unknown)).not.toContain('unknown-version-secret');

    memory.rows.set('alice:pantry', {
      userId: 'alice',
      moduleId: 'pantry',
      workspaceKey: 'default',
      schemaVersion: 1,
      state: {
        schemaVersion: 1,
        destination: 'disabled-secret',
        selectedRecordId: null,
        tabs: [],
        filters: {},
        sort: null,
        scroll: null,
      },
      updatedAt: new Date(),
    });
    const disabled = await service.read(alice, 'pantry');
    expect(disabled).toEqual({ status: 'landing', reason: 'unauthorized' });
    expect(JSON.stringify(disabled)).not.toContain('disabled-secret');
    expect(memory.rows.has('alice:pantry')).toBe(true);
  });

  it('discards a selected record the caller cannot open', async () => {
    const memory = new MemoryWorkspace();
    const gate: WorkspaceRecordGate = {
      inspect: ({ recordId }) =>
        Promise.resolve(recordId === 'forbidden' ? 'deny' : 'allow'),
    };
    const service = new WorkspaceService(
      memory as unknown as WorkspaceRepository,
      authorizer(() => null),
      modules(),
      gate,
    );
    memory.rows.set('alice:recipes', {
      userId: 'alice',
      moduleId: 'recipes',
      workspaceKey: 'default',
      schemaVersion: 1,
      state: {
        schemaVersion: 1,
        destination: '/recipes/forbidden',
        selectedRecordId: 'forbidden',
        tabs: [],
        filters: {},
        sort: null,
        scroll: 0,
      },
      updatedAt: new Date(),
    });
    const result = await service.read(alice, 'recipes');
    expect(result).toEqual({ status: 'landing', reason: 'unauthorized' });
    expect(JSON.stringify(result)).not.toContain('forbidden');
  });
});

class MemoryWorkspace {
  readonly rows = new Map<string, WorkspaceRow>();

  find(userId: string, moduleId: string): Promise<WorkspaceRow | null> {
    return Promise.resolve(this.rows.get(`${userId}:${moduleId}`) ?? null);
  }

  upsert(
    userId: string,
    moduleId: string,
    state: WorkspaceRow['state'],
  ): Promise<WorkspaceRow> {
    const row: WorkspaceRow = {
      userId,
      moduleId,
      workspaceKey: 'default',
      schemaVersion: 1,
      state,
      updatedAt: new Date(),
    };
    this.rows.set(`${userId}:${moduleId}`, row);
    return Promise.resolve(row);
  }
}

function modules(): ModuleRegistryService {
  return {
    get: (moduleId: string): Promise<ModuleSummary> => {
      if (moduleId === 'recipes' || moduleId === 'pantry') {
        return Promise.resolve({
          id: moduleId,
          name: moduleId,
          description: 'Fixture',
          version: '0.1.0',
          permissions: [`${moduleId}:read`, `${moduleId}:write`],
          enabled: true,
        });
      }
      return Promise.reject(new ModuleNotRegisteredError(moduleId));
    },
  } as unknown as ModuleRegistryService;
}

function authorizer(
  decide: (check: AuthorizationCheck) => AuthorizationDecision | null,
): AuthorizationService {
  return {
    authorizeCommand: (
      principal: AuthorizationPrincipal,
      check: AuthorizationCheck,
    ) => {
      const denied = decide(check);
      if (denied !== null) {
        return Promise.resolve(denied);
      }
      return Promise.resolve({
        allowed: true,
        request: {
          userId: principal.userId ?? '',
          householdId: principal.activeHouseholdId,
          moduleId: check.moduleId,
          permission: check.permission,
        },
      });
    },
  } as unknown as AuthorizationService;
}
