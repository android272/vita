import type { CommandContract } from './command.js';
import type { ModuleEventDeclarations } from './event.js';
import type { ModuleNotificationDeclarations } from './notification.js';
import type { SearchContract } from './search.js';
import type { RecordSensitivity } from './sensitivity.js';
import type { SettingsContract } from './settings.js';
import type { WidgetContract } from './widget.js';

/**
 * User-facing module action. Maps onto internal `<module>:read` /
 * `<module>:write` primitives. It is not a second permission vocabulary.
 */
export interface ModuleCapability {
  id: string;
  label: string;
  permissions: readonly string[];
}

/**
 * User-facing access profile. Maps onto this module's capabilities.
 */
export interface AccessProfile {
  id: string;
  label: string;
  capabilities: readonly string[];
}

/**
 * Platform contract version stored on the manifest.
 * Add a value here only when Vita Core can load it. Anything else fails startup.
 */
export const PLATFORM_VERSIONS = ['1'] as const;

export type PlatformVersion = (typeof PLATFORM_VERSIONS)[number];

export const CURRENT_PLATFORM_VERSION: PlatformVersion = '1';

export function isPlatformVersion(value: string): value is PlatformVersion {
  return (PLATFORM_VERSIONS as readonly string[]).includes(value);
}

/**
 * Lucide icon used when a v1 manifest omits `icon`.
 * `box` is a neutral Lucide name. Authors should set a real icon.
 */
export const DEFAULT_MODULE_ICON = 'box';

/**
 * How a route participates in workspace restore (docs/MODULES.md section 3).
 * `restore` keeps the destination in saved workspace state.
 * `landing` opens the module's safe landing instead of this destination.
 */
export const WORKSPACE_RESTORE_MODES = ['restore', 'landing'] as const;

export type WorkspaceRestoreMode = (typeof WORKSPACE_RESTORE_MODES)[number];

export interface RouteDeclaration {
  /** `<moduleId>.<name>`. */
  id: string;
  /** Absolute path, for example `/recipes/:id`. */
  path: string;
  label: string;
  aliases: readonly string[];
  permission: string;
  /** Whether the route may be opened directly. Authorization is checked again. */
  deepLink: boolean;
  workspaceRestore: WorkspaceRestoreMode;
  /** Another route id on this module, or null when the route is top-level. */
  parent: string | null;
}

/**
 * Application contract (docs/MODULES.md section 3).
 * This is the parsed manifest. A module that does not use a system leaves
 * that list empty. It does not skip the manifest and it does not invent a
 * second file format.
 */
export interface ApplicationContract {
  id: string;
  name: string;
  description: string;
  version: string;
  platformVersion: PlatformVersion;
  icon: string;
  /**
   * Used only when `InstanceModule` has no row for this id.
   * An existing row wins on every later startup.
   */
  defaultEnabled: boolean;
  categories: readonly string[];
  aliases: readonly string[];
  permissions: readonly string[];
  /**
   * Sensitivity applied to new records when the writer does not raise it.
   * Must be at least `mandatorySensitivity`.
   */
  defaultSensitivity: RecordSensitivity;
  /**
   * Lowest sensitivity a user may set. Users cannot lower a record below this.
   */
  mandatorySensitivity: RecordSensitivity;
  /** Optional user-facing capabilities. Empty when the manifest omits them. */
  capabilities: readonly ModuleCapability[];
  /** Optional user-facing access profiles. Empty when omitted. */
  accessProfiles: readonly AccessProfile[];
  routes: readonly RouteDeclaration[];
  commands: readonly CommandContract[];
  widgets: readonly WidgetContract[];
  searchProviders: readonly SearchContract[];
  settings: readonly SettingsContract[];
  events: ModuleEventDeclarations;
  /**
   * Events this module considers eligible for notification.
   * Empty means the module has not declared any. Core does not invent defaults.
   */
  notifications: ModuleNotificationDeclarations;
}

/** Parsed `module.json`. The same shape as `ApplicationContract`. */
export type ModuleManifest = ApplicationContract;
