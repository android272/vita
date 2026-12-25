export {
  CURRENT_PLATFORM_VERSION,
  DEFAULT_MODULE_ICON,
  PLATFORM_VERSIONS,
  WORKSPACE_RESTORE_MODES,
  isPlatformVersion,
  type AccessProfile,
  type ApplicationContract,
  type ModuleCapability,
  type ModuleManifest,
  type PlatformVersion,
  type RouteDeclaration,
  type WorkspaceRestoreMode,
} from './application.js';
export {
  COMMAND_CONTEXT_POLICIES,
  COMMAND_CONTEXTS,
  type CommandContext,
  type CommandContextPolicy,
  type CommandContract,
} from './command.js';
export { MODULE_MANIFEST_DEFAULTS } from './defaults.js';
export {
  EVENT_PAYLOAD_TYPES,
  EVENT_SENSITIVITIES,
  isEventPayloadType,
  type EventContract,
  type EventPayloadType,
  type EventSensitivity,
  type ModuleEventDeclarations,
} from './event.js';
export {
  SHOPPING_ITEM_PURCHASED_EVENT,
  SHOPPING_ITEM_PURCHASED_FIELDS,
  SHOPPING_PRIVATE_EVENT_NAME,
  type ShoppingItemPurchasedPayload,
} from './shopping-item-purchased.js';
export {
  SHOPPING_ITEM_UNPURCHASED_EVENT,
  SHOPPING_ITEM_UNPURCHASED_FIELDS,
  type ShoppingItemUnpurchasedPayload,
} from './shopping-item-unpurchased.js';
export {
  LUCIDE_ICON_PATTERN,
  MAX_MODULE_ID_LENGTH,
  MODULE_ID_PATTERN,
  PERMISSION_ID_PATTERN,
  isEventNameForModule,
  isIdempotencyKey,
  isKebabId,
  isLucideIconName,
  isModuleId,
  isModuleScopedName,
  isPermissionId,
} from './ids.js';
export {
  copyJsonObject,
  copyJsonValue,
  isJsonValue,
  type JsonObject,
  type JsonValue,
} from './json.js';
export { ModuleManifestParseError } from './manifest-error.js';
export { parseModuleManifest } from './parse-manifest.js';
export {
  HOUSEHOLD_RECORD_VISIBILITIES,
  OWNERSHIP_SCOPES,
  type AuthorizationRequest,
  type HouseholdRecordVisibility,
  type OwnershipScope,
  type PermissionContract,
  type PermissionResource,
  type RecordOwnership,
} from './permission.js';
export {
  RECORD_SENSITIVITIES,
  isRecordSensitivity,
  maxSensitivity,
  sensitivityRank,
  type RecordSensitivity,
} from './sensitivity.js';
export {
  NOTIFICATION_PREVIEW_KINDS,
  isNotificationPreviewKind,
  type ModuleNotificationDeclarations,
  type NotificationEventDeclaration,
  type NotificationPreviewKind,
} from './notification.js';
export { type PersistenceContract } from './persistence.js';
export { type SearchContract } from './search.js';
export {
  SETTING_SCOPES,
  SETTING_VALUE_TYPES,
  type SettingScope,
  type SettingValueType,
  type SettingsContract,
} from './settings.js';
export {
  WIDGET_SIZES,
  type WidgetContract,
  type WidgetSize,
} from './widget.js';
export {
  type WorkspaceContract,
  type WorkspaceRestoreFailure,
  type WorkspaceRestoreResult,
  type WorkspaceStateDocument,
} from './workspace.js';
