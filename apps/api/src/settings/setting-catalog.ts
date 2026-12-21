import { Injectable } from '@nestjs/common';
import type { JsonValue, SettingsContract } from '@vita/contracts';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import {
  assertThemeValue,
  CORE_SETTINGS,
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
        ...(setting.key === THEME_SETTING_KEY
          ? { validate: assertThemeValue }
          : {}),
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
