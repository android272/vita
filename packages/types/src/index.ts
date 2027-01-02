export {
  AUDIT_NAVIGATION_STATUSES,
  type AuditEventRecord,
  type AuditHistoryResponse,
  type AuditNavigationDescriptor,
  type AuditNavigationStatus,
} from './audit.js';

export const VITA_SERVICE_NAME = 'vita' as const;

export type VitaServiceName = typeof VITA_SERVICE_NAME;

export interface HealthStatus {
  name: VitaServiceName;
  status: 'ok';
  service: 'api';
}

export type HealthCheckState = 'ok' | 'error';

export interface ApiHealthChecks {
  api: 'ok';
  database: HealthCheckState;
  redis: HealthCheckState;
}

export type ApiHealthReport =
  | {
      name: VitaServiceName;
      status: 'ok';
      service: 'api';
      checks: {
        api: 'ok';
        database: 'ok';
        redis: 'ok';
      };
    }
  | {
      name: VitaServiceName;
      status: 'error';
      service: 'api';
      checks: ApiHealthChecks;
      error: string;
    };

/**
 * One module as returned by `GET /modules`.
 * `enabled` is the instance flag. `permissions` is always present; it is empty
 * when the manifest omits the field. The manifest type is `ModuleManifest`
 * in `@vita/contracts`. Phase 1 does not enforce permissions.
 */
/** A route the shell can offer as a destination. Authorization is checked again on open. */
export interface ModuleRouteSummary {
  id: string;
  path: string;
  label: string;
  aliases: string[];
}

/** A declared setting the palette can name. The value is not included. */
export interface ModuleSettingSummary {
  key: string;
  description: string;
  scope: string;
}

export interface ModuleSummary {
  id: string;
  name: string;
  description: string;
  version: string;
  permissions: string[];
  enabled: boolean;
  /** Lucide icon name. Omitted by older responses; the shell uses `box`. */
  icon?: string;
  /** Discovery categories. Omitted by older responses; the shell uses none. */
  categories?: string[];
  /** Alternate names for search. Omitted by older responses. */
  aliases?: string[];
  /** Destinations declared on the manifest. */
  routes?: ModuleRouteSummary[];
  /** Setting keys this module declares. Values stay on the settings API. */
  settings?: ModuleSettingSummary[];
}

/**
 * Instance role stored on `User.role`.
 * It covers instance settings and module administration.
 * It is not the role inside a household. That is `HouseholdRole`.
 * Phase 1 stores the role and does not enforce module permissions.
 */
export const USER_ROLES = ['ADMIN', 'MEMBER'] as const;

export type UserRole = (typeof USER_ROLES)[number];

export function isUserRole(value: string): value is UserRole {
  return (USER_ROLES as readonly string[]).includes(value);
}

/**
 * Role of a user inside one household, stored on `HouseholdMember.role`.
 * A person can be an instance admin and a member of a household, and can
 * hold a different household role in each household they belong to.
 */
export const HOUSEHOLD_ROLES = ['ADMIN', 'MEMBER'] as const;

export type HouseholdRole = (typeof HOUSEHOLD_ROLES)[number];

export function isHouseholdRole(value: string): value is HouseholdRole {
  return (HOUSEHOLD_ROLES as readonly string[]).includes(value);
}

/**
 * Account as shown to clients.
 * `role` is the instance role. Household membership is `HouseholdMembership`.
 * The password hash is never part of this type.
 */
export interface UserAccount {
  id: string;
  email: string | null;
  username: string | null;
  displayName: string;
  role: UserRole;
  active: boolean;
}

/** One household. Phase 1 setup uses the earliest row as the default. */
export interface HouseholdSummary {
  id: string;
  name: string;
}

/** Membership of one user in one household. `role` is the household role. */
export interface HouseholdMembership {
  id: string;
  userId: string;
  householdId: string;
  role: HouseholdRole;
}

/**
 * One active member of the signed-in household.
 * `GET /household/members` returns this list for pickers such as shopping
 * visibility. Email and username stay off this response.
 */
export interface HouseholdMemberSummary {
  id: string;
  displayName: string;
  role: HouseholdRole;
}

/** `GET /household/members`. */
export interface HouseholdMemberListResponse {
  members: HouseholdMemberSummary[];
}

/**
 * Signed-in user returned by `POST /auth/login` and `GET /auth/me`.
 * `user.role` is the instance role. `householdRole` is the role in
 * `activeHousehold`. The password hash is never part of this type.
 */
export interface AuthProfile {
  user: UserAccount;
  activeHousehold: HouseholdSummary | null;
  householdRole: HouseholdRole | null;
  memberships: HouseholdMembership[];
}

/** `GET /setup/status`. True once any instance admin exists. */
export interface SetupStatus {
  complete: boolean;
}

/**
 * `POST /setup`. `password` is present only when the server generated it.
 * It is returned once and is not stored.
 */
export interface SetupResult {
  user: UserAccount;
  household: HouseholdSummary;
  membership: HouseholdMembership;
  password?: string;
}

/**
 * `POST /users`. `user.role` is the instance role.
 * `membership.role` is the household role. They can differ.
 * `password` is present only when the server generated it.
 */
export interface CreatedUserResult {
  user: UserAccount;
  membership: HouseholdMembership;
  password?: string;
}

/** `POST /users/:id/password`. `password` is present only when generated. */
export interface PasswordResetResult {
  user: UserAccount;
  password?: string;
}

export type JsonValue =
  string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** One instance setting. `value` is the JSON stored for `key`. */
export interface InstanceSettingRecord {
  key: string;
  value: JsonValue;
}

/**
 * Display system for quantities. The same two values as `@vita/units`.
 * There is no per-user preference. A module or a recipe can override the
 * instance default.
 */
export const UNIT_SYSTEMS = ['IMPERIAL', 'METRIC'] as const;

export type UnitSystem = (typeof UNIT_SYSTEMS)[number];

export function isUnitSystem(value: string): value is UnitSystem {
  return (UNIT_SYSTEMS as readonly string[]).includes(value);
}

/**
 * Imperial or metric choice for volume, weight, and length.
 * Weight is mass. There is no per-user preference.
 */
export interface UnitDimensionDefaults {
  volume: UnitSystem;
  weight: UnitSystem;
  length: UnitSystem;
}

/**
 * Per-dimension module overrides.
 * Null inherits the instance default for that dimension.
 */
export interface UnitDimensionOverrides {
  volume: UnitSystem | null;
  weight: UnitSystem | null;
  length: UnitSystem | null;
}

/**
 * One module's unit system, as returned inside `GET /settings/unit-system`.
 * `override` is the single system when volume, weight, and length overrides
 * are the same non-null value, and null when the module inherits or the
 * dimensions differ. `overrides` is authoritative.
 * `effective` is volume's effective system, which matches weight and length
 * when the household uses one system. `effectiveSystems` is authoritative.
 */
export interface ModuleUnitSystemSetting {
  id: string;
  override: UnitSystem | null;
  effective: UnitSystem;
  overrides: UnitDimensionOverrides;
  effectiveSystems: UnitDimensionDefaults;
}

/**
 * `GET /settings/unit-system` and `PATCH /settings/unit-system`.
 * `instanceDefault` follows volume, and equals weight and length when they
 * agree. `defaults` is authoritative.
 */
export interface UnitSystemSettings {
  instanceDefault: UnitSystem;
  defaults: UnitDimensionDefaults;
  modules: ModuleUnitSystemSetting[];
}

/**
 * `GET` and `PATCH /settings/unit-system/modules/:id`.
 * `override` null means there is no single override for every dimension.
 * A null field in `overrides` inherits that dimension's instance default.
 */
export interface ModuleUnitSystemDetail {
  id: string;
  override: UnitSystem | null;
  instanceDefault: UnitSystem;
  effective: UnitSystem;
  defaults: UnitDimensionDefaults;
  overrides: UnitDimensionOverrides;
  effectiveSystems: UnitDimensionDefaults;
}

/** Where a resolved setting value came from. `default` is the declaration. */
export const SETTING_SOURCES = [
  'user',
  'module',
  'household',
  'instance',
  'default',
] as const;

export type SettingSource = (typeof SETTING_SOURCES)[number];

/** Scope stored on a settings declaration. User is the most specific. */
export const SETTING_DECLARATION_SCOPES = [
  'user',
  'module',
  'household',
  'instance',
] as const;

export type SettingDeclarationScope =
  (typeof SETTING_DECLARATION_SCOPES)[number];

/**
 * `GET` and `PUT /settings/values/:key`.
 * `source` is the tier that supplied `value`.
 * `declaredScope` is the setting's own scope, not the winning tier.
 */
export interface ResolvedSetting {
  key: string;
  value: JsonValue;
  source: SettingSource;
  declaredScope: SettingDeclarationScope;
}

/**
 * Admin Disabled. This is `InstanceModule.enabled` only.
 * It has no `locked` or `hidden` field.
 */
export interface ModuleDisabledState {
  readonly kind: 'disabled';
  readonly moduleId: string;
  /** False when an administrator has turned the module off. */
  readonly enabled: boolean;
}

/**
 * That user's privacy lock. Stored on `UserModulePrivacy.locked`.
 * It has no `enabled` field and does not disable the module for anyone else.
 */
export interface ModuleLockedState {
  readonly kind: 'locked';
  readonly userId: string;
  readonly householdId: string;
  readonly moduleId: string;
  readonly locked: boolean;
}

/**
 * That user's tucked-away privacy. Stored on `UserModulePrivacy.hidden`.
 * It has no `enabled` field. It can be combined with Locked.
 */
export interface ModuleHiddenState {
  readonly kind: 'hidden';
  readonly userId: string;
  readonly householdId: string;
  readonly moduleId: string;
  readonly hidden: boolean;
}

/** Disabled, Locked, and Hidden. The `kind` values are not interchangeable. */
export type ModuleAvailabilityState =
  ModuleDisabledState | ModuleLockedState | ModuleHiddenState;

/**
 * Both privacy flags for one user, household, and module.
 * A missing row is locked false and hidden false.
 * Admin disable is not part of this value.
 */
export interface UserModulePrivacyState {
  readonly userId: string;
  readonly householdId: string;
  readonly moduleId: string;
  readonly locked: boolean;
  readonly hidden: boolean;
}

export {
  WIDGET_DATA_STATES,
  type CommandDispatchResponse,
  type CommandMatchHit,
  type CommandSummary,
  type SearchHit,
  type SearchResponse,
  type WidgetDataResponse,
  type WidgetDataRow,
  type WidgetDataState,
  type WidgetSummary,
  type WorkspaceResponse,
  type WorkspaceStateBody,
} from './platform.js';
export {
  FILE_ASSET_STATUSES,
  isFileAssetStatus,
  type CreateFileUploadInput,
  type FileAssetRecord,
  type FileAssetStatus,
} from './file-asset.js';
export {
  RECIPE_COOK_ISSUE_CODES,
  RECIPE_COOK_MODES,
  RECIPE_NUTRITION_INGREDIENT_STATUSES,
  RECIPE_NUTRITION_SERVINGS_SOURCES,
  RECIPE_NUTRITION_STATUSES,
  type RecipeCookDeductionResponse,
  type RecipeCookDrawResponse,
  type RecipeCookFoodLogResponse,
  type RecipeCookIssueCode,
  type RecipeCookIssueResponse,
  type RecipeCookMode,
  type RecipeCookRequest,
  type RecipeCookResponse,
  type RecipeExtraTimeInput,
  type RecipeExtraTimeResponse,
  type RecipeHeadingInput,
  type RecipeHeadingResponse,
  type RecipeIngredientResponse,
  type RecipeListResponse,
  type RecipeSubRecipeResponse,
  type RecipeSubRecipeUnit,
  type RecipeNutritionIngredient,
  type RecipeNutritionIngredientStatus,
  type RecipeNutritionIssue,
  type RecipeNutritionResponse,
  type RecipeNutritionServingsSource,
  type RecipeNutritionStatus,
  type RecipeNutrientTotal,
  type RecipeIngredientInput,
  type RecipePhoto,
  type RecipeQuantityFormat,
  type RecipeRecordCookedRequest,
  type RecipeResponse,
  type RecipeStepInput,
  type RecipeStepResponse,
  type RecipeWriteInput,
} from './recipe.js';
export { RECIPE_QUANTITY_FORMATS, RECIPE_SUB_RECIPE_UNITS } from './recipe.js';
export {
  type CopyMealPlanWeekRequest,
  type CopyMealPlanWeekResponse,
  type CreateMealPlanEntryRequest,
  type CreateMealSlotRequest,
  type MealPlanEntryResponse,
  type MealPlanRangeResponse,
  type MealPlanRecipeSummary,
  type MealSlotListResponse,
  type MealSlotResponse,
  type MoveMealPlanEntryRequest,
  type UpdateMealPlanEntryRequest,
  type UpdateMealSlotRequest,
} from './meal-plan.js';
export {
  PANTRY_DOMAINS,
  PANTRY_FOOD_DOMAIN,
  isPantryDomain,
  type PantryConsumeResponse,
  type PantryDomain,
  type PantryDrawResponse,
  type PantryItemListResponse,
  type PantryItemResponse,
  type PantryLocationListResponse,
  type PantryLocationResponse,
  type PantryLocationTreeNode,
  type PantryRollupLocationResponse,
  type PantryRollupResponse,
} from './pantry.js';
export {
  SHOPPING_ITEM_GROUP_BY,
  SHOPPING_ITEM_SOURCES,
  SHOPPING_VISIBILITIES,
  isShoppingItemGroupBy,
  isShoppingItemSource,
  isShoppingVisibility,
  SHOPPING_RESTOCK_PANTRY_SETTING,
  type GenerateShoppingListFromMealPlanRequest,
  type GenerateShoppingListFromMealPlanResponse,
  type ShoppingClearCheckedResponse,
  type ShoppingItemCheckRequest,
  type ShoppingItemGroupBy,
  type ShoppingItemGroupResponse,
  type ShoppingItemListResponse,
  type ShoppingItemPurchasedEvent,
  type ShoppingItemResponse,
  type ShoppingItemSource,
  type ShoppingItemUnpurchasedEvent,
  type ShoppingListCollectionResponse,
  type ShoppingListResponse,
  type ShoppingVisibility,
} from './shopping.js';
export {
  FOOD_RECORD_SOURCES,
  FOOD_SOURCES,
  isFoodRecordSource,
  isFoodSource,
  type CreateFoodInput,
  type FoodNutrientAmount,
  type FoodNutrientInput,
  type FoodPortionInput,
  type FoodPortionRecord,
  type FoodProvenance,
  type FoodRecord,
  type FoodRecordSource,
  type FoodSearchPage,
  type FoodSearchQuery,
  type FoodSource,
  type UpdateFoodInput,
} from './food.js';
export {
  LINKED_FOOD_SOURCES,
  type LinkedFoodAdminStatus,
  type LinkedFoodQueuedRebuild,
  type LinkedFoodRebuildJobStatus,
  type LinkedFoodRebuildResult,
  type LinkedFoodRebuildStatus,
  type LinkedFoodSource,
} from './linked-food.js';
export {
  DEFAULT_NUTRIENT_DISPLAY,
  NUTRIENT_DISPLAY_TIERS,
  compareNutrientDisplay,
  isCoreNutrientCode,
  isCoreWarningNutrient,
  isNutrientDisplayTier,
  isUsdaNutrientNumber,
  readNutrientDisplayMetadata,
  type NutrientDisplayMetadata,
  type NutrientDisplayTier,
} from './nutrient.js';
export {
  FOOD_LOG_NUTRITION_SOURCES,
  FOOD_LOG_NUTRITION_STATUSES,
  type FoodLogEntryResponse,
  type FoodLogFoodSummary,
  type FoodLogListResponse,
  type FoodLogNutrientTotal,
  type FoodLogNutritionIssue,
  type FoodLogNutritionSnapshot,
  type FoodLogNutritionSource,
  type FoodLogNutritionStatus,
  type FoodLogPhoto,
  type FoodLogRecipeSummary,
  type FoodLogTotalsEntry,
  type FoodLogTotalsResponse,
  type FoodLogUpdateInput,
  type FoodLogWriteInput,
} from './food-log.js';
export {
  NUTRITION_IMPORT_ENTITY_TYPES,
  REFERENCE_IMPORT_REPORT_PHASES,
  REFERENCE_IMPORT_REPORT_REASON_LIMIT,
  REFERENCE_IMPORT_REPORT_SAMPLE_LIMIT,
  REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT,
  REFERENCE_IMPORT_REPORT_VERSION,
  REFERENCE_IMPORT_STATUSES,
  NUTRITION_IMPORT_SOURCES,
  CNF_DATASET_IDS,
  USDA_DATASET_IDS,
  USDA_UI_STATUSES,
  isNutritionImportSource,
  type NutritionImportEntityType,
  type ReferenceImportEntityCounts,
  type ReferenceImportEntityType,
  type ReferenceImportPhaseDurations,
  type ReferenceImportReasonGroup,
  type ReferenceImportReasonSample,
  type ReferenceImportReport,
  type ReferenceImportReportPhase,
  type ReferenceImportStatus,
  type NutritionImportSource,
  type ReferenceImportSummary,
  type ReferenceImportUnmappedCode,
  type UsdaActiveBatchStatus,
  type UsdaBatchItemStatus,
  type UsdaCatalogStatus,
  type CnfDatasetId,
  type CnfNutritionOverview,
  type CnfOfficialDatasetSummary,
  type UsdaDatasetId,
  type UsdaNutritionOverview,
  type UsdaOfficialDatasetSummary,
  type UsdaPruneSummary,
  type UsdaQueuedBatch,
  type UsdaUiStatus,
} from './reference-import.js';
export {
  NUTRITION_DATA_SOURCES,
  isNutritionDataSource,
  type NutritionDataSource,
  type NutritionDataSourceStatus,
  type NutritionDataSourcesResponse,
} from './nutrition-data-sources.js';
