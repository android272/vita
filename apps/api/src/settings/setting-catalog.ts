import { Injectable } from '@nestjs/common';
import type { JsonValue, SettingsContract } from '@vita/contracts';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import {
  assertModuleIdList,
  assertThemeValue,
  CORE_SETTINGS,
  OPEN_WORKSPACES_KEY,
  PINNED_MODULES_KEY,
  RECENT_MODULES_KEY,
  THEME_SETTING_KEY,
} from './core-settings.js';
import { SettingNotDeclaredError } from './setting-errors.js';
import { CORE_SETTING_OWNER } from './setting-key.js';

/** A declared setting plus the module that owns the write permission. */
export interface SettingDeclaration extends SettingsContract {
  /** `core` for Vita Core declarations. Otherwise the manifest id. */
  ownerModuleId: string;
  validate?(value: JsonValue): void;
}

/**
 * Core declarations plus every manifest `settings` list.
 * A repeated key stops startup. Unit defaults are not in this catalog.
 */
@Injectable()
export class SettingCatalog {
  constructor(private readonly registry: ModuleRegistryService) {}

  require(key: string): SettingDeclaration {
    const declaration = this.find(key);
    if (declaration === undefined) {
      throw new SettingNotDeclaredError(key);
    }
    return declaration;
  }

  find(key: string): SettingDeclaration | undefined {
    return this.declarations().get(key);
  }

  /** Loads the catalog so a duplicate key fails immediately. */
  assertReady(): void {
    this.declarations();
  }

  private declarations(): Map<string, SettingDeclaration> {
    const declarations = new Map<string, SettingDeclaration>();
    for (const setting of CORE_SETTINGS) {
      this.add(declarations, {
        ...setting,
        ownerModuleId: CORE_SETTING_OWNER,
        ...validatorFor(setting.key),
      });
    }
    for (const entry of this.registry.manifestSettings()) {
      this.add(declarations, {
        ...entry.setting,
        ownerModuleId: entry.moduleId,
      });
    }
    return declarations;
  }

  private add(
    declarations: Map<string, SettingDeclaration>,
    declaration: SettingDeclaration,
  ): void {
    if (declarations.has(declaration.key)) {
      throw new Error(`Setting ${declaration.key} is declared more than once.`);
    }
    declarations.set(declaration.key, declaration);
  }
}

function validatorFor(
  key: string,
): { validate: (value: JsonValue) => void } | Record<string, never> {
  if (key === THEME_SETTING_KEY) {
    return { validate: assertThemeValue };
  }
  if (
    key === PINNED_MODULES_KEY ||
    key === RECENT_MODULES_KEY ||
    key === OPEN_WORKSPACES_KEY
  ) {
    return {
      validate: (value: JsonValue) => {
        assertModuleIdList(key, value);
      },
    };
  }
  return {};
}
