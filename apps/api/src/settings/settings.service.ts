import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import type { SettingScope } from '@vita/contracts';
import type { ResolvedSetting, UserRole } from '@vita/types';
import { AuthorizationService } from '../authorization/authorization.service.js';
import type { SessionAuthorization } from '../authorization/authorization.service.js';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import { instanceAdminDenial } from '../registry/admin.guard.js';
import { ModuleRegistryUnavailableError } from '../registry/module-errors.js';
import { coreSettingPermissions } from './core-settings.js';
import { resolutionScopes, resolveDeclaredSetting } from './resolve-setting.js';
import type { StoredSettingScopes } from './resolve-setting.js';
import type { SettingDeclaration } from './setting-catalog.js';
import { SettingCatalog } from './setting-catalog.js';
import {
  SettingScopeError,
  SettingWriteForbiddenError,
  UnitDefaultSettingError,
} from './setting-errors.js';
import {
  CORE_SETTING_OWNER,
  isSecuritySettingKey,
  isUnitDefaultKey,
  scopeIsWritable,
} from './setting-key.js';
import type { SettingAddress, SettingStore } from './setting-store.js';
import { SETTING_STORE } from './setting-store.js';
import { requireSettingType } from './setting-value.js';

export interface SettingActor {
  userId: string;
  instanceRole: UserRole;
  /** Active household on the server session. Never a client-supplied id. */
  activeHouseholdId: string | null;
}

export interface SettingWriteOptions {
  scope?: SettingScope;
  /** Set only when the client sent a household id. A mismatch is rejected. */
  clientHouseholdId?: string;
}

/**
 * Four-tier settings. Resolution for a non-security value starts at the
 * declaration's scope and walks module, household, instance, then the
 * declared default. A user value does not override a less specific setting
 * and does not grant a permission or change shopping visibility.
 * Unit defaults stay on `UnitSystemService`.
 */
@Injectable()
export class SettingsService implements OnModuleInit {
  private readonly logger = new Logger(SettingsService.name);

  constructor(
    @Inject(SETTING_STORE) private readonly store: SettingStore,
    private readonly catalog: SettingCatalog,
    private readonly authorization: AuthorizationService,
  ) {}

  async onModuleInit(): Promise<void> {
    try {
      this.catalog.assertReady();
    } catch (error: unknown) {
      if (error instanceof ModuleRegistryUnavailableError) {
        this.logger.error(error.message);
        return;
      }
      throw error;
    }
  }

  async resolve(
    key: string,
    actor: SettingActor,
    clientHouseholdId?: string,
  ): Promise<ResolvedSetting> {
    const declaration = this.declarationFor(key);
    await this.authorize(declaration, actor, clientHouseholdId);
    return this.resolveDeclaration(declaration, actor);
  }

  async set(
    key: string,
    value: unknown,
    actor: SettingActor,
    options: SettingWriteOptions = {},
  ): Promise<ResolvedSetting> {
    const prepared = await this.prepareWrite(key, actor, options);
    const stored = requireSettingType(
      prepared.declaration.key,
      value,
      prepared.declaration.type,
    );
    prepared.declaration.validate?.(stored);
    await this.store.write(
      this.address(prepared.declaration, prepared.scope, actor),
      stored,
    );
    return this.resolveDeclaration(prepared.declaration, actor);
  }

  async clear(
    key: string,
    actor: SettingActor,
    options: SettingWriteOptions = {},
  ): Promise<ResolvedSetting> {
    const prepared = await this.prepareWrite(key, actor, options);
    await this.store.clear(
      this.address(prepared.declaration, prepared.scope, actor),
    );
    return this.resolveDeclaration(prepared.declaration, actor);
  }

  private async prepareWrite(
    key: string,
    actor: SettingActor,
    options: SettingWriteOptions,
  ): Promise<{ declaration: SettingDeclaration; scope: SettingScope }> {
    const declaration = this.declarationFor(key);
    await this.authorize(declaration, actor, options.clientHouseholdId);
    const scope = options.scope ?? declaration.scope;
    assertWriter(declaration, scope, actor.instanceRole);
    return { declaration, scope };
  }

  private declarationFor(key: string): SettingDeclaration {
    const trimmed = key.trim();
    if (trimmed === '' || /\s/u.test(trimmed)) {
      throw new SettingScopeError(
        key,
        'Setting key is empty or contains whitespace.',
      );
    }
    if (isUnitDefaultKey(trimmed)) {
      throw new UnitDefaultSettingError(trimmed);
    }
    return this.catalog.require(trimmed);
  }

  private async authorize(
    declaration: SettingDeclaration,
    actor: SettingActor,
    clientHouseholdId: string | undefined,
  ): Promise<void> {
    const request = {
      userId: actor.userId,
      householdId: actor.activeHouseholdId,
      moduleId: declaration.ownerModuleId,
      permission: declaration.writePermission,
    };
    const session: SessionAuthorization = {
      activeHouseholdId: actor.activeHouseholdId,
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    };
    const decision =
      declaration.ownerModuleId === CORE_SETTING_OWNER
        ? await this.authorization.authorizeCoreSetting(
            request,
            session,
            coreSettingPermissions(),
          )
        : await this.authorization.authorize(request, session);
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
  }

  private async resolveDeclaration(
    declaration: SettingDeclaration,
    actor: SettingActor,
  ): Promise<ResolvedSetting> {
    const stored = await this.readScopes(declaration, actor);
    const resolved = resolveDeclaredSetting(declaration, stored);
    return {
      key: declaration.key,
      value: resolved.value,
      source: resolved.source,
      declaredScope: declaration.scope,
    };
  }

  private async readScopes(
    declaration: SettingDeclaration,
    actor: SettingActor,
  ): Promise<StoredSettingScopes> {
    const householdId = actor.activeHouseholdId;
    if (householdId === null || householdId.trim() === '') {
      throw new SettingWriteForbiddenError(
        'An active household membership is required.',
      );
    }
    const stored: StoredSettingScopes = {};
    for (const scope of resolutionScopes(declaration)) {
      const value = await this.store.read(
        this.address(declaration, scope, actor),
      );
      if (value.present) {
        stored[scope] = value.value;
      }
    }
    return stored;
  }

  private address(
    declaration: SettingDeclaration,
    scope: SettingScope,
    actor: SettingActor,
  ): SettingAddress {
    return {
      scope,
      key: declaration.key,
      moduleId: declaration.ownerModuleId,
      userId: actor.userId,
      householdId: actor.activeHouseholdId ?? '',
    };
  }
}

function assertWriter(
  declaration: SettingDeclaration,
  scope: SettingScope,
  role: UserRole,
): void {
  if (scope !== 'user') {
    const denial = instanceAdminDenial(role);
    if (denial !== undefined) {
      throw new SettingWriteForbiddenError(denial);
    }
  }
  if (scope === 'user' && isSecuritySettingKey(declaration.key)) {
    throw new SettingScopeError(
      declaration.key,
      'A user setting cannot grant a permission or change shopping visibility.',
    );
  }
  if (!scopeIsWritable(declaration.scope, scope)) {
    throw new SettingScopeError(
      declaration.key,
      `Setting ${declaration.key} is ${declaration.scope} scope and cannot be written at ${scope} scope.`,
    );
  }
}
