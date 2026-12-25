import {
  isPlatformVersion,
  PLATFORM_VERSIONS,
  type AccessProfile,
  type ModuleCapability,
  type ModuleManifest,
  type RouteDeclaration,
  WORKSPACE_RESTORE_MODES,
} from './application.js';
import {
  COMMAND_CONTEXT_POLICIES,
  COMMAND_CONTEXTS,
  type CommandContract,
} from './command.js';
import { MODULE_MANIFEST_DEFAULTS } from './defaults.js';
import {
  EVENT_SENSITIVITIES,
  type EventContract,
  type ModuleEventDeclarations,
} from './event.js';
import {
  isEventNameForModule,
  isIdempotencyKey,
  isKebabId,
  isLucideIconName,
  isModuleId,
  isModuleScopedName,
  isPermissionId,
  isSettingKey,
  MAX_MODULE_ID_LENGTH,
} from './ids.js';
import {
  copyJsonObject,
  copyJsonValue,
  isJsonValue,
  type JsonObject,
  type JsonValue,
} from './json.js';
import { ModuleManifestParseError } from './manifest-error.js';
import {
  NOTIFICATION_PREVIEW_KINDS,
  type ModuleNotificationDeclarations,
  type NotificationEventDeclaration,
} from './notification.js';
import type { SearchContract } from './search.js';
import {
  RECORD_SENSITIVITIES,
  sensitivityRank,
  type RecordSensitivity,
} from './sensitivity.js';
import {
  SETTING_SCOPES,
  SETTING_VALUE_TYPES,
  type SettingsContract,
  type SettingValueType,
} from './settings.js';
import { WIDGET_SIZES, type WidgetContract } from './widget.js';

const MODULE_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;

const MANIFEST_FIELDS = new Set([
  'id',
  'name',
  'description',
  'version',
  'platformVersion',
  'icon',
  'defaultEnabled',
  'categories',
  'aliases',
  'permissions',
  'defaultSensitivity',
  'mandatorySensitivity',
  'capabilities',
  'accessProfiles',
  'routes',
  'commands',
  'widgets',
  'searchProviders',
  'settings',
  'events',
  'notifications',
]);

const NOTIFICATION_OBJECT_FIELDS = new Set(['events']);
const NOTIFICATION_EVENT_FIELDS = new Set(['name', 'preview']);

const ROUTE_FIELDS = new Set([
  'id',
  'path',
  'label',
  'aliases',
  'permission',
  'deepLink',
  'workspaceRestore',
  'parent',
]);

const COMMAND_FIELDS = new Set([
  'id',
  'title',
  'description',
  'aliases',
  'moduleId',
  'category',
  'contexts',
  'permission',
  'input',
  'contextPolicy',
  'confirm',
]);

const WIDGET_FIELDS = new Set([
  'id',
  'title',
  'description',
  'icon',
  'sizes',
  'configSchema',
  'defaultConfig',
  'configVersion',
  'permission',
]);

const SEARCH_FIELDS = new Set([
  'id',
  'moduleId',
  'recordType',
  'permission',
  'fields',
  'aliases',
]);

const SETTING_FIELDS = new Set([
  'key',
  'scope',
  'type',
  'default',
  'description',
  'writePermission',
]);

const EVENT_FIELDS = new Set([
  'name',
  'version',
  'moduleId',
  'payloadSchema',
  'sensitivity',
  'idempotency',
]);

const EVENT_OBJECT_FIELDS = new Set(['publishes', 'subscribes']);

const CAPABILITY_FIELDS = new Set(['id', 'label', 'permissions']);

const ACCESS_PROFILE_FIELDS = new Set(['id', 'label', 'capabilities']);

/**
 * Parse a module manifest. v1 objects keep loading: omitted v2 fields use
 * `MODULE_MANIFEST_DEFAULTS` and empty capability lists. Unknown fields,
 * invalid ids, and an unsupported `platformVersion` throw.
 */
export function parseModuleManifest(
  value: unknown,
  source: string,
): ModuleManifest {
  const record = parseRecord(value, source, 'Manifest must be a JSON object.');
  rejectUnknown(record, MANIFEST_FIELDS, source, '');

  const id = parseManifestId(record, source);
  const name = requiredString(record, 'name', source);
  const description = requiredString(record, 'description', source);
  const version = requiredString(record, 'version', source);
  if (!MODULE_VERSION.test(version)) {
    throw new ModuleManifestParseError(
      source,
      `version "${version}" must be major.minor.patch.`,
    );
  }

  const permissions = parsePermissions(record, source);
  const declared = new Set(permissions);
  const capabilities = parseCapabilities(record, source, declared);
  const capabilityIds = new Set(
    capabilities.map((capability) => capability.id),
  );

  return {
    id,
    name,
    description,
    version,
    platformVersion: parsePlatformVersion(record, source),
    icon: parseIcon(record, source),
    defaultEnabled: parseDefaultEnabled(record, source),
    categories: parseOptionalKebabList(record, 'categories', source),
    aliases: parseOptionalPhrases(record, 'aliases', source),
    permissions,
    ...parseSensitivity(record, source),
    capabilities,
    accessProfiles: parseAccessProfiles(
      record,
      source,
      capabilityIds,
      capabilities.length > 0,
    ),
    routes: parseRoutes(optionalValue(record, 'routes'), source, id, declared),
    commands: parseCommands(
      optionalValue(record, 'commands'),
      source,
      id,
      declared,
    ),
    widgets: parseWidgets(
      optionalValue(record, 'widgets'),
      source,
      id,
      declared,
    ),
    searchProviders: parseSearchProviders(
      optionalValue(record, 'searchProviders'),
      source,
      id,
      declared,
    ),
    settings: parseSettings(
      optionalValue(record, 'settings'),
      source,
      id,
      declared,
    ),
    events: parseEvents(optionalValue(record, 'events'), source, id),
    notifications: parseNotifications(
      optionalValue(record, 'notifications'),
      source,
      id,
    ),
  };
}

function parseManifestId(
  record: Record<string, unknown>,
  source: string,
): string {
  const id = requiredString(record, 'id', source);
  if (!isModuleId(id)) {
    throw new ModuleManifestParseError(
      source,
      `id "${id}" must be lowercase kebab-case of at most ${MAX_MODULE_ID_LENGTH} characters.`,
    );
  }
  return id;
}

function parsePlatformVersion(
  record: Record<string, unknown>,
  source: string,
): ModuleManifest['platformVersion'] {
  if (!hasOwn(record, 'platformVersion')) {
    return MODULE_MANIFEST_DEFAULTS.platformVersion;
  }
  const value = record.platformVersion;
  if (typeof value === 'string' && isPlatformVersion(value)) {
    return value;
  }
  const supported = PLATFORM_VERSIONS.map((version) =>
    JSON.stringify(version),
  ).join(', ');
  throw new ModuleManifestParseError(
    source,
    `platformVersion ${JSON.stringify(value)} is not supported. Supported platformVersion values: ${supported}.`,
  );
}

function parseIcon(record: Record<string, unknown>, source: string): string {
  if (!hasOwn(record, 'icon')) {
    return MODULE_MANIFEST_DEFAULTS.icon;
  }
  const value = record.icon;
  if (typeof value !== 'string' || !isLucideIconName(value)) {
    throw new ModuleManifestParseError(
      source,
      `icon ${JSON.stringify(value)} must be a Lucide icon name in kebab-case, such as "book-open".`,
    );
  }
  return value;
}

function parseSensitivity(
  record: Record<string, unknown>,
  source: string,
): {
  defaultSensitivity: RecordSensitivity;
  mandatorySensitivity: RecordSensitivity;
} {
  const mandatorySensitivity = hasOwn(record, 'mandatorySensitivity')
    ? parseEnum(
        record.mandatorySensitivity,
        RECORD_SENSITIVITIES,
        source,
        'mandatorySensitivity',
      )
    : MODULE_MANIFEST_DEFAULTS.mandatorySensitivity;
  const defaultSensitivity = hasOwn(record, 'defaultSensitivity')
    ? parseEnum(
        record.defaultSensitivity,
        RECORD_SENSITIVITIES,
        source,
        'defaultSensitivity',
      )
    : maxDefault(mandatorySensitivity);
  if (
    sensitivityRank(defaultSensitivity) < sensitivityRank(mandatorySensitivity)
  ) {
    throw new ModuleManifestParseError(
      source,
      `defaultSensitivity "${defaultSensitivity}" is below mandatorySensitivity "${mandatorySensitivity}".`,
    );
  }
  return { defaultSensitivity, mandatorySensitivity };
}

function maxDefault(
  mandatorySensitivity: RecordSensitivity,
): RecordSensitivity {
  return sensitivityRank(MODULE_MANIFEST_DEFAULTS.defaultSensitivity) >=
    sensitivityRank(mandatorySensitivity)
    ? MODULE_MANIFEST_DEFAULTS.defaultSensitivity
    : mandatorySensitivity;
}

function parseDefaultEnabled(
  record: Record<string, unknown>,
  source: string,
): boolean {
  if (!hasOwn(record, 'defaultEnabled')) {
    return MODULE_MANIFEST_DEFAULTS.defaultEnabled;
  }
  if (typeof record.defaultEnabled !== 'boolean') {
    throw new ModuleManifestParseError(
      source,
      'defaultEnabled must be a boolean.',
    );
  }
  return record.defaultEnabled;
}

function parsePermissions(
  record: Record<string, unknown>,
  source: string,
): string[] {
  if (!hasOwn(record, 'permissions')) {
    return [];
  }
  const value = record.permissions;
  if (!Array.isArray(value)) {
    throw new ModuleManifestParseError(
      source,
      'permissions must be an array of strings.',
    );
  }
  const permissions: string[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (typeof entry !== 'string' || !isPermissionId(entry)) {
      throw new ModuleManifestParseError(
        source,
        'each permission must be lowercase, like food_log:read or camera.',
      );
    }
    if (seen.has(entry)) {
      throw new ModuleManifestParseError(
        source,
        `permission "${entry}" is listed more than once.`,
      );
    }
    seen.add(entry);
    permissions.push(entry);
  }
  return permissions;
}

function parseCapabilities(
  record: Record<string, unknown>,
  source: string,
  declared: ReadonlySet<string>,
): ModuleCapability[] {
  if (!hasOwn(record, 'capabilities')) {
    return [];
  }
  const records = parseRecordArray(record.capabilities, source, 'capabilities');
  const capabilities: ModuleCapability[] = [];
  const ids = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const item = requireItem(records, index, source, 'capabilities');
    const path = `capabilities[${index}]`;
    rejectUnknown(item, CAPABILITY_FIELDS, source, path);
    const id = parseKebabValue(
      requireKey(item, 'id', source, path),
      source,
      `${path}.id`,
    );
    rememberId(ids, id, source, `${path}.id`);
    const permissions = parsePermissionList(
      requireKey(item, 'permissions', source, path),
      source,
      `${path}.permissions`,
    );
    for (const permission of permissions) {
      assertDeclaredPermission(
        permission,
        declared,
        source,
        `${path}.permissions`,
      );
    }
    capabilities.push({
      id,
      label: parseText(
        requireKey(item, 'label', source, path),
        source,
        `${path}.label`,
      ),
      permissions,
    });
  }
  return capabilities;
}

function parseAccessProfiles(
  record: Record<string, unknown>,
  source: string,
  capabilityIds: ReadonlySet<string>,
  capabilitiesDeclared: boolean,
): AccessProfile[] {
  if (!hasOwn(record, 'accessProfiles')) {
    return [];
  }
  const records = parseRecordArray(
    record.accessProfiles,
    source,
    'accessProfiles',
  );
  const profiles: AccessProfile[] = [];
  const ids = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const item = requireItem(records, index, source, 'accessProfiles');
    const path = `accessProfiles[${index}]`;
    rejectUnknown(item, ACCESS_PROFILE_FIELDS, source, path);
    const id = parseKebabValue(
      requireKey(item, 'id', source, path),
      source,
      `${path}.id`,
    );
    rememberId(ids, id, source, `${path}.id`);
    const capabilities = parseKebabList(
      requireKey(item, 'capabilities', source, path),
      source,
      `${path}.capabilities`,
      true,
    );
    if (capabilitiesDeclared) {
      for (const capability of capabilities) {
        if (!capabilityIds.has(capability)) {
          throw new ModuleManifestParseError(
            source,
            `${path}.capabilities "${capability}" is not declared in capabilities.`,
          );
        }
      }
    }
    profiles.push({
      id,
      label: parseText(
        requireKey(item, 'label', source, path),
        source,
        `${path}.label`,
      ),
      capabilities,
    });
  }
  return profiles;
}

function parsePermissionList(
  value: unknown,
  source: string,
  path: string,
): string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ModuleManifestParseError(
      source,
      `${path} must be a non-empty array of permission ids.`,
    );
  }
  const permissions: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const permission = parsePermissionValue(
      value[index],
      source,
      `${path}[${index}]`,
    );
    if (seen.has(permission)) {
      throw new ModuleManifestParseError(
        source,
        `${path} lists "${permission}" more than once.`,
      );
    }
    seen.add(permission);
    permissions.push(permission);
  }
  return permissions;
}

function parseKebabValue(value: unknown, source: string, path: string): string {
  if (typeof value !== 'string' || !isKebabId(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} ${JSON.stringify(value)} must be lowercase kebab-case.`,
    );
  }
  return value;
}

function parseRoutes(
  value: unknown,
  source: string,
  moduleId: string,
  permissions: ReadonlySet<string>,
): RouteDeclaration[] {
  if (value === undefined) {
    return [];
  }
  const records = parseRecordArray(value, source, 'routes');
  const routes: RouteDeclaration[] = [];
  const ids = new Set<string>();
  const paths = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const record = requireItem(records, index, source, 'routes');
    const path = `routes[${index}]`;
    rejectUnknown(record, ROUTE_FIELDS, source, path);
    const id = parseScopedName(
      requireKey(record, 'id', source, path),
      source,
      `${path}.id`,
      moduleId,
    );
    rememberId(ids, id, source, `${path}.id`);
    const routePath = parseRoutePath(
      requireKey(record, 'path', source, path),
      source,
      `${path}.path`,
    );
    if (paths.has(routePath)) {
      throw new ModuleManifestParseError(
        source,
        `${path}.path "${routePath}" is listed more than once.`,
      );
    }
    paths.add(routePath);
    const permission = parsePermissionValue(
      requireKey(record, 'permission', source, path),
      source,
      `${path}.permission`,
    );
    assertDeclaredPermission(
      permission,
      permissions,
      source,
      `${path}.permission`,
    );
    routes.push({
      id,
      path: routePath,
      label: parseText(
        requireKey(record, 'label', source, path),
        source,
        `${path}.label`,
      ),
      aliases: parsePhrases(
        requireKey(record, 'aliases', source, path),
        source,
        `${path}.aliases`,
      ),
      permission,
      deepLink: parseBoolean(
        requireKey(record, 'deepLink', source, path),
        source,
        `${path}.deepLink`,
      ),
      workspaceRestore: parseEnum(
        requireKey(record, 'workspaceRestore', source, path),
        WORKSPACE_RESTORE_MODES,
        source,
        `${path}.workspaceRestore`,
      ),
      parent: parseOptionalParent(record, source, path, moduleId),
    });
  }
  for (let index = 0; index < routes.length; index += 1) {
    const route = routes[index];
    if (route === undefined || route.parent === null) {
      continue;
    }
    if (route.parent === route.id || !ids.has(route.parent)) {
      throw new ModuleManifestParseError(
        source,
        `routes[${index}].parent "${route.parent}" must be another route id on this module.`,
      );
    }
  }
  return routes;
}

function parseCommands(
  value: unknown,
  source: string,
  moduleId: string,
  permissions: ReadonlySet<string>,
): CommandContract[] {
  if (value === undefined) {
    return [];
  }
  const records = parseRecordArray(value, source, 'commands');
  const commands: CommandContract[] = [];
  const ids = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const record = requireItem(records, index, source, 'commands');
    const path = `commands[${index}]`;
    rejectUnknown(record, COMMAND_FIELDS, source, path);
    const id = parseScopedName(
      requireKey(record, 'id', source, path),
      source,
      `${path}.id`,
      moduleId,
    );
    rememberId(ids, id, source, `${path}.id`);
    const commandModuleId = parseModuleIdValue(
      requireKey(record, 'moduleId', source, path),
      source,
      `${path}.moduleId`,
    );
    if (commandModuleId !== moduleId) {
      throw new ModuleManifestParseError(
        source,
        `${path}.moduleId "${commandModuleId}" must match the manifest id "${moduleId}".`,
      );
    }
    const permission = parsePermissionValue(
      requireKey(record, 'permission', source, path),
      source,
      `${path}.permission`,
    );
    assertDeclaredPermission(
      permission,
      permissions,
      source,
      `${path}.permission`,
    );
    commands.push({
      id,
      title: parseText(
        requireKey(record, 'title', source, path),
        source,
        `${path}.title`,
      ),
      description: parseText(
        requireKey(record, 'description', source, path),
        source,
        `${path}.description`,
      ),
      aliases: parsePhrases(
        requireKey(record, 'aliases', source, path),
        source,
        `${path}.aliases`,
      ),
      moduleId: commandModuleId,
      category: parseText(
        requireKey(record, 'category', source, path),
        source,
        `${path}.category`,
      ),
      contexts: parseEnumList(
        requireKey(record, 'contexts', source, path),
        COMMAND_CONTEXTS,
        source,
        `${path}.contexts`,
      ),
      permission,
      input: parseJsonObject(
        requireKey(record, 'input', source, path),
        source,
        `${path}.input`,
      ),
      contextPolicy: parseEnum(
        requireKey(record, 'contextPolicy', source, path),
        COMMAND_CONTEXT_POLICIES,
        source,
        `${path}.contextPolicy`,
      ),
      confirm: parseBoolean(
        requireKey(record, 'confirm', source, path),
        source,
        `${path}.confirm`,
      ),
    });
  }
  return commands;
}

function parseWidgets(
  value: unknown,
  source: string,
  moduleId: string,
  permissions: ReadonlySet<string>,
): WidgetContract[] {
  if (value === undefined) {
    return [];
  }
  const records = parseRecordArray(value, source, 'widgets');
  const widgets: WidgetContract[] = [];
  const ids = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const record = requireItem(records, index, source, 'widgets');
    const path = `widgets[${index}]`;
    rejectUnknown(record, WIDGET_FIELDS, source, path);
    const id = parseScopedName(
      requireKey(record, 'id', source, path),
      source,
      `${path}.id`,
      moduleId,
    );
    rememberId(ids, id, source, `${path}.id`);
    const permission = parsePermissionValue(
      requireKey(record, 'permission', source, path),
      source,
      `${path}.permission`,
    );
    assertDeclaredPermission(
      permission,
      permissions,
      source,
      `${path}.permission`,
    );
    const icon = requireKey(record, 'icon', source, path);
    if (typeof icon !== 'string' || !isLucideIconName(icon)) {
      throw new ModuleManifestParseError(
        source,
        `${path}.icon ${JSON.stringify(icon)} must be a Lucide icon name in kebab-case, such as "book-open".`,
      );
    }
    widgets.push({
      id,
      title: parseText(
        requireKey(record, 'title', source, path),
        source,
        `${path}.title`,
      ),
      description: parseText(
        requireKey(record, 'description', source, path),
        source,
        `${path}.description`,
      ),
      icon,
      sizes: parseEnumList(
        requireKey(record, 'sizes', source, path),
        WIDGET_SIZES,
        source,
        `${path}.sizes`,
      ),
      configSchema: parseJsonObject(
        requireKey(record, 'configSchema', source, path),
        source,
        `${path}.configSchema`,
      ),
      defaultConfig: parseJsonObject(
        requireKey(record, 'defaultConfig', source, path),
        source,
        `${path}.defaultConfig`,
      ),
      configVersion: parsePositiveInteger(
        requireKey(record, 'configVersion', source, path),
        source,
        `${path}.configVersion`,
      ),
      permission,
    });
  }
  return widgets;
}

function parseSearchProviders(
  value: unknown,
  source: string,
  moduleId: string,
  permissions: ReadonlySet<string>,
): SearchContract[] {
  if (value === undefined) {
    return [];
  }
  const records = parseRecordArray(value, source, 'searchProviders');
  const providers: SearchContract[] = [];
  const ids = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const record = requireItem(records, index, source, 'searchProviders');
    const path = `searchProviders[${index}]`;
    rejectUnknown(record, SEARCH_FIELDS, source, path);
    const id = parseScopedName(
      requireKey(record, 'id', source, path),
      source,
      `${path}.id`,
      moduleId,
    );
    rememberId(ids, id, source, `${path}.id`);
    const providerModuleId = parseModuleIdValue(
      requireKey(record, 'moduleId', source, path),
      source,
      `${path}.moduleId`,
    );
    if (providerModuleId !== moduleId) {
      throw new ModuleManifestParseError(
        source,
        `${path}.moduleId "${providerModuleId}" must match the manifest id "${moduleId}".`,
      );
    }
    const recordType = requireKey(record, 'recordType', source, path);
    if (typeof recordType !== 'string' || !isKebabId(recordType)) {
      throw new ModuleManifestParseError(
        source,
        `${path}.recordType ${JSON.stringify(recordType)} must be lowercase kebab-case.`,
      );
    }
    const permission = parsePermissionValue(
      requireKey(record, 'permission', source, path),
      source,
      `${path}.permission`,
    );
    assertDeclaredPermission(
      permission,
      permissions,
      source,
      `${path}.permission`,
    );
    providers.push({
      id,
      moduleId: providerModuleId,
      recordType,
      permission,
      fields: parseKebabList(
        requireKey(record, 'fields', source, path),
        source,
        `${path}.fields`,
        false,
      ),
      aliases: parsePhrases(
        requireKey(record, 'aliases', source, path),
        source,
        `${path}.aliases`,
      ),
    });
  }
  return providers;
}

function parseSettings(
  value: unknown,
  source: string,
  moduleId: string,
  permissions: ReadonlySet<string>,
): SettingsContract[] {
  if (value === undefined) {
    return [];
  }
  const records = parseRecordArray(value, source, 'settings');
  const settings: SettingsContract[] = [];
  const keys = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const record = requireItem(records, index, source, 'settings');
    const path = `settings[${index}]`;
    rejectUnknown(record, SETTING_FIELDS, source, path);
    const key = requireKey(record, 'key', source, path);
    if (typeof key !== 'string' || !isSettingKey(moduleId, key)) {
      throw new ModuleManifestParseError(
        source,
        `${path}.key ${JSON.stringify(key)} must look like "${moduleId}.name" or "core.name".`,
      );
    }
    if (keys.has(key)) {
      throw new ModuleManifestParseError(
        source,
        `${path}.key "${key}" is listed more than once.`,
      );
    }
    keys.add(key);
    const type = parseEnum(
      requireKey(record, 'type', source, path),
      SETTING_VALUE_TYPES,
      source,
      `${path}.type`,
    );
    const writePermission = parsePermissionValue(
      requireKey(record, 'writePermission', source, path),
      source,
      `${path}.writePermission`,
    );
    assertDeclaredPermission(
      writePermission,
      permissions,
      source,
      `${path}.writePermission`,
    );
    settings.push({
      key,
      scope: parseEnum(
        requireKey(record, 'scope', source, path),
        SETTING_SCOPES,
        source,
        `${path}.scope`,
      ),
      type,
      default: parseSettingDefault(
        requireKey(record, 'default', source, path),
        type,
        source,
        `${path}.default`,
      ),
      description: parseText(
        requireKey(record, 'description', source, path),
        source,
        `${path}.description`,
      ),
      writePermission,
    });
  }
  return settings;
}

function parseEvents(
  value: unknown,
  source: string,
  moduleId: string,
): ModuleEventDeclarations {
  if (value === undefined) {
    return { publishes: [], subscribes: [] };
  }
  const record = parseRecord(
    value,
    source,
    'events must be an object with publishes and subscribes.',
  );
  rejectUnknown(record, EVENT_OBJECT_FIELDS, source, 'events');
  return {
    publishes: parseEventList(
      requireKey(record, 'publishes', source, 'events'),
      source,
      'events.publishes',
      moduleId,
      'publish',
    ),
    subscribes: parseEventList(
      requireKey(record, 'subscribes', source, 'events'),
      source,
      'events.subscribes',
      moduleId,
      'subscribe',
    ),
  };
}

function parseEventList(
  value: unknown,
  source: string,
  path: string,
  manifestId: string,
  role: 'publish' | 'subscribe',
): EventContract[] {
  const records = parseRecordArray(value, source, path);
  const events: EventContract[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const record = requireItem(records, index, source, path);
    const where = `${path}[${index}]`;
    rejectUnknown(record, EVENT_FIELDS, source, where);
    const eventModuleId = parseModuleIdValue(
      requireKey(record, 'moduleId', source, where),
      source,
      `${where}.moduleId`,
    );
    if (role === 'publish' && eventModuleId !== manifestId) {
      throw new ModuleManifestParseError(
        source,
        `${where}.moduleId "${eventModuleId}" must match the manifest id "${manifestId}".`,
      );
    }
    const name = requireKey(record, 'name', source, where);
    if (
      typeof name !== 'string' ||
      !isEventNameForModule(eventModuleId, name)
    ) {
      throw new ModuleManifestParseError(
        source,
        `${where}.name ${JSON.stringify(name)} must be a dotted name starting with "${eventModuleId}.".`,
      );
    }
    const version = parsePositiveInteger(
      requireKey(record, 'version', source, where),
      source,
      `${where}.version`,
    );
    const identity = `${name}@${version}`;
    if (seen.has(identity)) {
      throw new ModuleManifestParseError(
        source,
        `${where}.name "${name}" version ${version} is listed more than once.`,
      );
    }
    seen.add(identity);
    const idempotency = requireKey(record, 'idempotency', source, where);
    if (typeof idempotency !== 'string' || !isIdempotencyKey(idempotency)) {
      throw new ModuleManifestParseError(
        source,
        `${where}.idempotency ${JSON.stringify(idempotency)} must be a key subscribers can store, such as "eventId".`,
      );
    }
    events.push({
      name,
      version,
      moduleId: eventModuleId,
      payloadSchema: parseJsonObject(
        requireKey(record, 'payloadSchema', source, where),
        source,
        `${where}.payloadSchema`,
      ),
      sensitivity: parseEnum(
        requireKey(record, 'sensitivity', source, where),
        EVENT_SENSITIVITIES,
        source,
        `${where}.sensitivity`,
      ),
      idempotency,
    });
  }
  return events;
}

function parseNotifications(
  value: unknown,
  source: string,
  moduleId: string,
): ModuleNotificationDeclarations {
  if (value === undefined) {
    return { events: [] };
  }
  const record = parseRecord(
    value,
    source,
    'notifications must be an object with events.',
  );
  rejectUnknown(record, NOTIFICATION_OBJECT_FIELDS, source, 'notifications');
  const records = parseRecordArray(
    requireKey(record, 'events', source, 'notifications'),
    source,
    'notifications.events',
  );
  const events: NotificationEventDeclaration[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < records.length; index += 1) {
    const item = requireItem(records, index, source, 'notifications.events');
    const where = `notifications.events[${index}]`;
    rejectUnknown(item, NOTIFICATION_EVENT_FIELDS, source, where);
    const name = requireKey(item, 'name', source, where);
    if (typeof name !== 'string' || !isEventNameForModule(moduleId, name)) {
      throw new ModuleManifestParseError(
        source,
        `${where}.name ${JSON.stringify(name)} must be a dotted name starting with "${moduleId}.".`,
      );
    }
    if (seen.has(name)) {
      throw new ModuleManifestParseError(
        source,
        `${where}.name "${name}" is listed more than once.`,
      );
    }
    seen.add(name);
    const preview = hasOwn(item, 'preview')
      ? parseEnum(
          item.preview,
          NOTIFICATION_PREVIEW_KINDS,
          source,
          `${where}.preview`,
        )
      : 'identifiers-only';
    events.push({ name, preview });
  }
  return { events };
}

function parseOptionalParent(
  record: Record<string, unknown>,
  source: string,
  path: string,
  moduleId: string,
): string | null {
  if (!hasOwn(record, 'parent') || record.parent === null) {
    return null;
  }
  return parseScopedName(record.parent, source, `${path}.parent`, moduleId);
}

function parseRoutePath(value: unknown, source: string, path: string): string {
  const routePath = parseText(value, source, path);
  if (
    !routePath.startsWith('/') ||
    routePath.includes('//') ||
    routePath.includes('..') ||
    /[\s?#\\]/.test(routePath) ||
    !/^\/[A-Za-z0-9._~:@/-]*$/.test(routePath)
  ) {
    throw new ModuleManifestParseError(
      source,
      `${path} "${routePath}" must be an absolute path such as "/recipes/:id".`,
    );
  }
  return routePath;
}

function parseSettingDefault(
  value: unknown,
  type: SettingValueType,
  source: string,
  path: string,
): JsonValue {
  if (!isJsonValue(value)) {
    throw new ModuleManifestParseError(source, `${path} must be JSON.`);
  }
  if (!settingDefaultMatches(value, type)) {
    throw new ModuleManifestParseError(
      source,
      `${path} must match type "${type}".`,
    );
  }
  return copyJsonValue(value);
}

function settingDefaultMatches(
  value: JsonValue,
  type: SettingValueType,
): boolean {
  if (type === 'boolean') {
    return typeof value === 'boolean';
  }
  if (type === 'string') {
    return typeof value === 'string';
  }
  if (type === 'number') {
    return typeof value === 'number';
  }
  return typeof value === 'number' && Number.isInteger(value);
}

function parseScopedName(
  value: unknown,
  source: string,
  path: string,
  moduleId: string,
): string {
  if (typeof value !== 'string' || !isModuleScopedName(moduleId, value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} ${JSON.stringify(value)} must look like "${moduleId}.name".`,
    );
  }
  return value;
}

function parseModuleIdValue(
  value: unknown,
  source: string,
  path: string,
): string {
  if (typeof value !== 'string' || !isModuleId(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} ${JSON.stringify(value)} must be lowercase kebab-case.`,
    );
  }
  return value;
}

function parsePermissionValue(
  value: unknown,
  source: string,
  path: string,
): string {
  if (typeof value !== 'string' || !isPermissionId(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} ${JSON.stringify(value)} must be a permission id such as "recipes:read" or "camera".`,
    );
  }
  return value;
}

function assertDeclaredPermission(
  permission: string,
  declared: ReadonlySet<string>,
  source: string,
  path: string,
): void {
  if (!declared.has(permission)) {
    throw new ModuleManifestParseError(
      source,
      `${path} "${permission}" is not declared in permissions.`,
    );
  }
}

function parseOptionalKebabList(
  record: Record<string, unknown>,
  key: string,
  source: string,
): string[] {
  if (!hasOwn(record, key)) {
    return [];
  }
  return parseKebabList(record[key], source, key, true);
}

function parseOptionalPhrases(
  record: Record<string, unknown>,
  key: string,
  source: string,
): string[] {
  if (!hasOwn(record, key)) {
    return [];
  }
  return parsePhrases(record[key], source, key);
}

function parseKebabList(
  value: unknown,
  source: string,
  path: string,
  allowEmpty: boolean,
): string[] {
  if (!Array.isArray(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} must be an array of lowercase kebab-case strings.`,
    );
  }
  if (!allowEmpty && value.length === 0) {
    throw new ModuleManifestParseError(
      source,
      `${path} must list at least one value.`,
    );
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (typeof entry !== 'string' || !isKebabId(entry)) {
      throw new ModuleManifestParseError(
        source,
        `${path}[${index}] ${JSON.stringify(entry)} must be lowercase kebab-case.`,
      );
    }
    if (seen.has(entry)) {
      throw new ModuleManifestParseError(
        source,
        `${path} lists "${entry}" more than once.`,
      );
    }
    seen.add(entry);
    result.push(entry);
  }
  return result;
}

function parsePhrases(value: unknown, source: string, path: string): string[] {
  if (!Array.isArray(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} must be an array of strings.`,
    );
  }
  const result: string[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (!isText(entry)) {
      throw new ModuleManifestParseError(
        source,
        `${path}[${index}] must be a non-empty string without surrounding whitespace.`,
      );
    }
    if (seen.has(entry)) {
      throw new ModuleManifestParseError(
        source,
        `${path} lists "${entry}" more than once.`,
      );
    }
    seen.add(entry);
    result.push(entry);
  }
  return result;
}

function parseEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  source: string,
  path: string,
): T {
  if (
    typeof value !== 'string' ||
    !(allowed as readonly string[]).includes(value)
  ) {
    throw new ModuleManifestParseError(
      source,
      `${path} ${JSON.stringify(value)} is not supported. Supported values: ${allowed.join(', ')}.`,
    );
  }
  return value as T;
}

function parseEnumList<T extends string>(
  value: unknown,
  allowed: readonly T[],
  source: string,
  path: string,
): T[] {
  if (!Array.isArray(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} must be an array. Supported values: ${allowed.join(', ')}.`,
    );
  }
  if (value.length === 0) {
    throw new ModuleManifestParseError(
      source,
      `${path} must list at least one of: ${allowed.join(', ')}.`,
    );
  }
  const result: T[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const entry = parseEnum(value[index], allowed, source, `${path}[${index}]`);
    if (seen.has(entry)) {
      throw new ModuleManifestParseError(
        source,
        `${path} lists "${entry}" more than once.`,
      );
    }
    seen.add(entry);
    result.push(entry);
  }
  return result;
}

function parseJsonObject(
  value: unknown,
  source: string,
  path: string,
): JsonObject {
  if (!isRecord(value) || !isJsonValue(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} must be a JSON object.`,
    );
  }
  return copyJsonObject(value);
}

function parsePositiveInteger(
  value: unknown,
  source: string,
  path: string,
): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ModuleManifestParseError(
      source,
      `${path} must be an integer greater than or equal to 1.`,
    );
  }
  return value;
}

function parseBoolean(value: unknown, source: string, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new ModuleManifestParseError(source, `${path} must be a boolean.`);
  }
  return value;
}

function parseText(value: unknown, source: string, path: string): string {
  if (!isText(value)) {
    throw new ModuleManifestParseError(
      source,
      `${path} must be a non-empty string without surrounding whitespace.`,
    );
  }
  return value;
}

function optionalValue(record: Record<string, unknown>, key: string): unknown {
  if (!hasOwn(record, key)) {
    return undefined;
  }
  return record[key];
}

function requireKey(
  record: Record<string, unknown>,
  key: string,
  source: string,
  path: string,
): unknown {
  if (!hasOwn(record, key)) {
    const where = path === '' ? key : `${path}.${key}`;
    throw new ModuleManifestParseError(source, `${where} is required.`);
  }
  return record[key];
}

function requiredString(
  record: Record<string, unknown>,
  key: 'id' | 'name' | 'description' | 'version',
  source: string,
): string {
  const value = record[key];
  if (!isText(value)) {
    throw new ModuleManifestParseError(
      source,
      `${key} must be a non-empty string without surrounding whitespace.`,
    );
  }
  return value;
}

function parseRecord(
  value: unknown,
  source: string,
  message: string,
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new ModuleManifestParseError(source, message);
  }
  return value;
}

function parseRecordArray(
  value: unknown,
  source: string,
  path: string,
): Record<string, unknown>[] {
  if (!Array.isArray(value)) {
    throw new ModuleManifestParseError(source, `${path} must be an array.`);
  }
  const records: Record<string, unknown>[] = [];
  for (let index = 0; index < value.length; index += 1) {
    const entry = value[index];
    if (!isRecord(entry)) {
      throw new ModuleManifestParseError(
        source,
        `${path}[${index}] must be an object.`,
      );
    }
    records.push(entry);
  }
  return records;
}

function requireItem(
  records: readonly Record<string, unknown>[],
  index: number,
  source: string,
  path: string,
): Record<string, unknown> {
  const record = records[index];
  if (record === undefined) {
    throw new ModuleManifestParseError(source, `${path}[${index}] is missing.`);
  }
  return record;
}

function rememberId(
  seen: Set<string>,
  id: string,
  source: string,
  path: string,
): void {
  if (seen.has(id)) {
    throw new ModuleManifestParseError(
      source,
      `${path} "${id}" is listed more than once.`,
    );
  }
  seen.add(id);
}

function rejectUnknown(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  source: string,
  path: string,
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) {
      const message =
        path === ''
          ? `Unknown field "${key}".`
          : `${path} has unknown field "${key}".`;
      throw new ModuleManifestParseError(source, message);
    }
  }
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return (
    typeof value === 'string' && value.trim() !== '' && value === value.trim()
  );
}
