import type {
  AuthProfile,
  CommandDispatchResponse,
  CommandMatchHit,
  CommandSummary,
  CreateFoodInput,
  CreatedUserResult,
  FoodRecord,
  FoodSearchPage,
  FoodSearchQuery,
  HouseholdRole,
  JsonValue,
  ModuleSummary,
  ModuleUnitSystemDetail,
  PasswordResetResult,
  PantryConsumeResponse,
  PantryItemListResponse,
  PantryItemResponse,
  PantryLocationListResponse,
  PantryLocationResponse,
  RecipeListResponse,
  RecipeNutritionResponse,
  RecipeResponse,
  RecipeWriteInput,
  ResolvedSetting,
  SearchResponse,
  SetupResult,
  SetupStatus,
  UnitDimensionDefaults,
  UnitSystem,
  UnitSystemSettings,
  UpdateFoodInput,
  UserAccount,
  UserRole,
  WidgetDataResponse,
  WidgetSummary,
  WorkspaceResponse,
  WorkspaceStateBody,
  CopyMealPlanWeekRequest,
  CopyMealPlanWeekResponse,
  CreateMealPlanEntryRequest,
  CreateMealSlotRequest,
  GenerateShoppingListFromMealPlanRequest,
  GenerateShoppingListFromMealPlanResponse,
  HouseholdMemberListResponse,
  MealPlanEntryResponse,
  MealPlanRangeResponse,
  MealSlotListResponse,
  MealSlotResponse,
  MoveMealPlanEntryRequest,
  ShoppingClearCheckedResponse,
  ShoppingItemListResponse,
  ShoppingItemResponse,
  ShoppingListCollectionResponse,
  ShoppingListResponse,
  UpdateMealPlanEntryRequest,
  UpdateMealSlotRequest,
  AuditHistoryResponse,
  AuditNavigationDescriptor,
  FoodLogEntryResponse,
  FoodLogListResponse,
  FoodLogTotalsResponse,
  FoodLogUpdateInput,
  FoodLogWriteInput,
  NutritionDataSourcesResponse,
  CnfNutritionOverview,
  UsdaDatasetId,
  UsdaNutritionOverview,
  UsdaPruneSummary,
  UsdaQueuedBatch,
  LinkedFoodAdminStatus,
  LinkedFoodQueuedRebuild,
  LinkedFoodRebuildJobStatus,
  LinkedFoodSource,
} from '@vita/types';
import {
  parseCreatedUser,
  parsePasswordReset,
  parseSetupResult,
  parseSetupStatus,
  parseUserAccount,
  parseUserList,
} from './account-response.js';
import { normalizeApiBaseUrl } from './api-base-url.js';
import { ApiClientError, isAbortError } from './api-error.js';
import { parseAuditHistory, parseAuditNavigation } from './audit-response.js';
import {
  parseCnfOverview,
  parseUsdaOverview,
  parseUsdaPrune,
  parseUsdaQueuedBatch,
} from './reference-import-response.js';
import { parseNutritionDataSources } from './nutrition-data-sources-response.js';
import {
  parseLinkedFoodAdminStatus,
  parseLinkedFoodQueuedRebuild,
  parseLinkedFoodRebuildJobStatus,
} from './linked-food-response.js';
import { parseAuthProfile } from './auth-profile.js';
import { parseFoodRecord, parseFoodSearchPage } from './food-response.js';
import {
  createPantryClient,
  type PantryConsumeInput,
  type PantryHouseholdConsumeInput,
  type PantryItemCreateInput,
  type PantryItemListQuery,
  type PantryItemUpdateInput,
  type PantryLocationCreateInput,
  type PantryLocationDeleteInput,
  type PantryLocationUpdateInput,
} from './pantry-client.js';
import { createMealPlanClient } from './meal-plan-client.js';
import {
  createFoodLogClient,
  type FoodLogListQuery,
  type FoodLogTotalsQuery,
} from './food-log-client.js';
import { createHouseholdClient } from './household-client.js';
import {
  createShoppingClient,
  type ShoppingItemCheckInput,
  type ShoppingItemCreateInput,
  type ShoppingItemListQuery,
  type ShoppingItemUpdateInput,
  type ShoppingListCreateInput,
  type ShoppingListUpdateInput,
} from './shopping-client.js';
import {
  parseRecipe,
  parseRecipeList,
  parseRecipeNutrition,
  recipeNutritionUrl,
  recipePhotoUrl,
  recipeSearchUrl,
  recipeUrl,
  type RecipeNutritionQuery,
  type RecipeSearchInput,
} from './recipe-response.js';
import { parseResolvedSetting, settingUrl } from './setting-response.js';
import {
  createSampleNote as postSampleNote,
  dispatchCommand as postCommand,
  listCommands as fetchCommands,
  listSampleNotes as fetchSampleNotes,
  listWidgets as fetchWidgets,
  loadWidgetData as postWidgetData,
  matchCommands as fetchCommandMatches,
  readWorkspace as fetchWorkspace,
  searchRecords as fetchSearch,
  writeWorkspace as putWorkspace,
  type CommandDispatchInput,
  type CreateSampleNoteInput,
  type SampleNoteBody,
} from './platform-api.js';
import {
  parseModuleUnitSystem,
  parseUnitSystemSettings,
} from './unit-system.js';

export { ApiClientError, isAbortError };
export type { RecipeNutritionQuery, RecipeSearchInput };

/**
 * Hand-written Vita API client.
 * The API does not publish an OpenAPI document, so this client is maintained
 * against the JSON returned by the API (see docs/MODULES.md and docs/auth.md).
 */

/** Same rule as the module registry: lowercase kebab-case. */
const MODULE_ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;
const MODULE_VERSION = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const CONNECTION_URL = /(postgres(?:ql)?|redis):\/\/\S+/gi;

export type ApiFetch = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface LoginInput {
  identifier: string;
  password: string;
}

export interface SetupInput {
  displayName: string;
  householdName: string;
  email?: string;
  username?: string;
  /** Omit to have the server generate a password and return it once. */
  password?: string;
  /** Browser locale or region. The server guesses the instance unit system. */
  locale?: string;
  /** Preset for volume, weight, and length. A named dimension replaces it. */
  unitSystem?: UnitSystem;
  volumeUnitSystem?: UnitSystem;
  weightUnitSystem?: UnitSystem;
  lengthUnitSystem?: UnitSystem;
  unitDefaults?: Partial<UnitDimensionDefaults>;
}

export interface InstanceUnitSystemInput {
  unitSystem?: UnitSystem;
  volumeUnitSystem?: UnitSystem;
  weightUnitSystem?: UnitSystem;
  lengthUnitSystem?: UnitSystem;
  unitDefaults?: Partial<UnitDimensionDefaults>;
}

export interface ModuleUnitSystemInput {
  unitSystem?: UnitSystem | null;
  volumeUnitSystem?: UnitSystem | null;
  weightUnitSystem?: UnitSystem | null;
  lengthUnitSystem?: UnitSystem | null;
  unitDefaults?: {
    volume?: UnitSystem | null;
    weight?: UnitSystem | null;
    length?: UnitSystem | null;
  };
}

export interface CreateUserInput {
  displayName: string;
  role: UserRole;
  email?: string;
  username?: string;
  householdRole?: HouseholdRole;
  /** Omit to have the server generate a password and return it once. */
  password?: string;
}

export interface UpdateUserInput {
  displayName?: string;
  role?: UserRole;
}

export interface ResetPasswordInput {
  /** Omit to have the server generate a password and return it once. */
  password?: string;
}

export interface ApiClient {
  listModules(signal?: AbortSignal): Promise<ModuleSummary[]>;
  login(input: LoginInput, signal?: AbortSignal): Promise<AuthProfile>;
  logout(signal?: AbortSignal): Promise<void>;
  me(signal?: AbortSignal): Promise<AuthProfile>;
  setupStatus(signal?: AbortSignal): Promise<SetupStatus>;
  setup(input: SetupInput, signal?: AbortSignal): Promise<SetupResult>;
  listUsers(signal?: AbortSignal): Promise<UserAccount[]>;
  createUser(
    input: CreateUserInput,
    signal?: AbortSignal,
  ): Promise<CreatedUserResult>;
  updateUser(
    id: string,
    input: UpdateUserInput,
    signal?: AbortSignal,
  ): Promise<UserAccount>;
  deactivateUser(id: string, signal?: AbortSignal): Promise<UserAccount>;
  reactivateUser(id: string, signal?: AbortSignal): Promise<UserAccount>;
  resetUserPassword(
    id: string,
    input: ResetPasswordInput,
    signal?: AbortSignal,
  ): Promise<PasswordResetResult>;
  setModuleEnabled(
    id: string,
    enabled: boolean,
    signal?: AbortSignal,
  ): Promise<ModuleSummary>;
  getUnitSystem(signal?: AbortSignal): Promise<UnitSystemSettings>;
  setInstanceUnitSystem(
    unitSystem: UnitSystem,
    signal?: AbortSignal,
  ): Promise<UnitSystemSettings>;
  getModuleUnitSystem(
    id: string,
    signal?: AbortSignal,
  ): Promise<ModuleUnitSystemDetail>;
  setModuleUnitSystem(
    id: string,
    unitSystem: UnitSystem | null,
    signal?: AbortSignal,
  ): Promise<ModuleUnitSystemDetail>;
  setInstanceUnitDefaults(
    input: InstanceUnitSystemInput,
    signal?: AbortSignal,
  ): Promise<UnitSystemSettings>;
  setModuleUnitDefaults(
    id: string,
    input: ModuleUnitSystemInput,
    signal?: AbortSignal,
  ): Promise<ModuleUnitSystemDetail>;
  createFood(input: CreateFoodInput, signal?: AbortSignal): Promise<FoodRecord>;
  searchFoods(
    input: FoodSearchQuery,
    signal?: AbortSignal,
  ): Promise<FoodSearchPage>;
  getFood(id: string, signal?: AbortSignal): Promise<FoodRecord>;
  updateFood(
    id: string,
    input: UpdateFoodInput,
    signal?: AbortSignal,
  ): Promise<FoodRecord>;
  deleteFood(id: string, signal?: AbortSignal): Promise<FoodRecord>;
  searchRecipes(
    input?: RecipeSearchInput,
    signal?: AbortSignal,
  ): Promise<RecipeListResponse>;
  getRecipe(id: string, signal?: AbortSignal): Promise<RecipeResponse>;
  getRecipeNutrition(
    id: string,
    input?: RecipeNutritionQuery,
    signal?: AbortSignal,
  ): Promise<RecipeNutritionResponse>;
  createRecipe(
    input: RecipeWriteInput,
    signal?: AbortSignal,
  ): Promise<RecipeResponse>;
  updateRecipe(
    id: string,
    input: RecipeWriteInput,
    signal?: AbortSignal,
  ): Promise<RecipeResponse>;
  deleteRecipe(id: string, signal?: AbortSignal): Promise<void>;
  listPantryLocations(
    signal?: AbortSignal,
  ): Promise<PantryLocationListResponse>;
  createPantryLocation(
    input: PantryLocationCreateInput,
    signal?: AbortSignal,
  ): Promise<PantryLocationResponse>;
  updatePantryLocation(
    id: string,
    input: PantryLocationUpdateInput,
    signal?: AbortSignal,
  ): Promise<PantryLocationResponse>;
  deletePantryLocation(
    id: string,
    input?: PantryLocationDeleteInput,
    signal?: AbortSignal,
  ): Promise<void>;
  listPantryItems(
    query?: PantryItemListQuery,
    signal?: AbortSignal,
  ): Promise<PantryItemListResponse>;
  createPantryItem(
    input: PantryItemCreateInput,
    signal?: AbortSignal,
  ): Promise<PantryItemResponse>;
  updatePantryItem(
    id: string,
    input: PantryItemUpdateInput,
    signal?: AbortSignal,
  ): Promise<PantryItemResponse>;
  deletePantryItem(id: string, signal?: AbortSignal): Promise<void>;
  consumePantryItem(
    id: string,
    input: PantryConsumeInput,
    signal?: AbortSignal,
  ): Promise<PantryConsumeResponse>;
  consumePantry(
    input: PantryHouseholdConsumeInput,
    signal?: AbortSignal,
  ): Promise<PantryConsumeResponse>;
  listMealPlan(
    start: string,
    end: string,
    signal?: AbortSignal,
  ): Promise<MealPlanRangeResponse>;
  listMealSlots(signal?: AbortSignal): Promise<MealSlotListResponse>;
  createMealSlot(
    input: CreateMealSlotRequest,
    signal?: AbortSignal,
  ): Promise<MealSlotResponse>;
  updateMealSlot(
    id: string,
    input: UpdateMealSlotRequest,
    signal?: AbortSignal,
  ): Promise<MealSlotResponse>;
  deleteMealSlot(id: string, signal?: AbortSignal): Promise<void>;
  createMealPlanEntry(
    input: CreateMealPlanEntryRequest,
    signal?: AbortSignal,
  ): Promise<MealPlanEntryResponse>;
  updateMealPlanEntry(
    id: string,
    input: UpdateMealPlanEntryRequest,
    signal?: AbortSignal,
  ): Promise<MealPlanEntryResponse>;
  moveMealPlanEntry(
    id: string,
    input: MoveMealPlanEntryRequest,
    signal?: AbortSignal,
  ): Promise<MealPlanEntryResponse>;
  deleteMealPlanEntry(id: string, signal?: AbortSignal): Promise<void>;
  copyMealPlanWeek(
    input: CopyMealPlanWeekRequest,
    signal?: AbortSignal,
  ): Promise<CopyMealPlanWeekResponse>;
  generateShoppingListFromMealPlan(
    input: GenerateShoppingListFromMealPlanRequest,
    signal?: AbortSignal,
  ): Promise<GenerateShoppingListFromMealPlanResponse>;
  listHouseholdMembers(
    signal?: AbortSignal,
  ): Promise<HouseholdMemberListResponse>;
  listFoodLog(
    query?: FoodLogListQuery,
    signal?: AbortSignal,
  ): Promise<FoodLogListResponse>;
  getFoodLogTotals(
    query: FoodLogTotalsQuery,
    signal?: AbortSignal,
  ): Promise<FoodLogTotalsResponse>;
  getFoodLogEntry(
    id: string,
    signal?: AbortSignal,
  ): Promise<FoodLogEntryResponse>;
  createFoodLogEntry(
    input: FoodLogWriteInput,
    signal?: AbortSignal,
  ): Promise<FoodLogEntryResponse>;
  updateFoodLogEntry(
    id: string,
    input: FoodLogUpdateInput,
    signal?: AbortSignal,
  ): Promise<FoodLogEntryResponse>;
  deleteFoodLogEntry(id: string, signal?: AbortSignal): Promise<void>;
  /** Multipart field `file`. JPEG, PNG, or WebP. Replaces any current photo. */
  attachFoodLogPhoto(
    id: string,
    file: Blob,
    signal?: AbortSignal,
  ): Promise<FoodLogEntryResponse>;
  removeFoodLogPhoto(
    id: string,
    signal?: AbortSignal,
  ): Promise<FoodLogEntryResponse>;
  listShoppingLists(
    signal?: AbortSignal,
  ): Promise<ShoppingListCollectionResponse>;
  createShoppingList(
    input: ShoppingListCreateInput,
    signal?: AbortSignal,
  ): Promise<ShoppingListResponse>;
  getShoppingList(
    id: string,
    signal?: AbortSignal,
  ): Promise<ShoppingListResponse>;
  updateShoppingList(
    id: string,
    input: ShoppingListUpdateInput,
    signal?: AbortSignal,
  ): Promise<ShoppingListResponse>;
  deleteShoppingList(id: string, signal?: AbortSignal): Promise<void>;
  listShoppingItems(
    listId: string,
    query?: ShoppingItemListQuery,
    signal?: AbortSignal,
  ): Promise<ShoppingItemListResponse>;
  addShoppingItem(
    listId: string,
    input: ShoppingItemCreateInput,
    signal?: AbortSignal,
  ): Promise<ShoppingItemResponse>;
  clearCheckedShoppingItems(
    listId: string,
    signal?: AbortSignal,
  ): Promise<ShoppingClearCheckedResponse>;
  getShoppingItem(
    id: string,
    signal?: AbortSignal,
  ): Promise<ShoppingItemResponse>;
  updateShoppingItem(
    id: string,
    input: ShoppingItemUpdateInput,
    signal?: AbortSignal,
  ): Promise<ShoppingItemResponse>;
  checkShoppingItem(
    id: string,
    input?: ShoppingItemCheckInput,
    signal?: AbortSignal,
  ): Promise<ShoppingItemResponse>;
  uncheckShoppingItem(
    id: string,
    signal?: AbortSignal,
  ): Promise<ShoppingItemResponse>;
  deleteShoppingItem(id: string, signal?: AbortSignal): Promise<void>;
  /** Multipart field `file`. JPEG, PNG, or WebP. Replaces any current photo. */
  attachRecipePhoto(
    id: string,
    file: Blob,
    signal?: AbortSignal,
  ): Promise<RecipeResponse>;
  removeRecipePhoto(id: string, signal?: AbortSignal): Promise<RecipeResponse>;
  listCommands(signal?: AbortSignal): Promise<CommandSummary[]>;
  matchCommands(
    query: string,
    signal?: AbortSignal,
  ): Promise<CommandMatchHit[]>;
  dispatchCommand(
    id: string,
    input: CommandDispatchInput,
    signal?: AbortSignal,
  ): Promise<CommandDispatchResponse>;
  listWidgets(signal?: AbortSignal): Promise<WidgetSummary[]>;
  loadWidgetData(
    id: string,
    body: {
      config?: { [key: string]: string | number | boolean | null };
      configVersion?: number;
    },
    signal?: AbortSignal,
  ): Promise<WidgetDataResponse>;
  searchRecords(query: string, signal?: AbortSignal): Promise<SearchResponse>;
  readWorkspace(
    moduleId: string,
    signal?: AbortSignal,
  ): Promise<WorkspaceResponse>;
  writeWorkspace(
    moduleId: string,
    state: WorkspaceStateBody,
    signal?: AbortSignal,
  ): Promise<WorkspaceResponse>;
  listSampleNotes(signal?: AbortSignal): Promise<SampleNoteBody[]>;
  createSampleNote(
    input: CreateSampleNoteInput,
    signal?: AbortSignal,
  ): Promise<SampleNoteBody>;
  /** `GET /settings/values/:key`. The session picks the household. */
  getSetting(key: string, signal?: AbortSignal): Promise<ResolvedSetting>;
  /**
   * `PUT /settings/values/:key` with `{ value }` and no scope.
   * The server uses the setting's declared scope. For `core.theme` that is the user.
   */
  setSetting(
    key: string,
    value: JsonValue,
    signal?: AbortSignal,
  ): Promise<ResolvedSetting>;
  /** `GET /audit/history`. Interim visibility is the caller's own actions and Personal records. */
  listAuditHistory(signal?: AbortSignal): Promise<AuditHistoryResponse>;
  /** `GET /audit/events/:id/resource`. Fresh authorization; no record content. */
  resolveAuditResource(
    eventId: string,
    signal?: AbortSignal,
  ): Promise<AuditNavigationDescriptor>;
  /**
   * `GET /nutrition/sources`. Catalog status for Data sources and About.
   * Available to a signed-in household member. Omits import errors and paths.
   */
  getNutritionDataSources(
    signal?: AbortSignal,
  ): Promise<NutritionDataSourcesResponse>;
  /** `GET /reference-data/imports/usda/overview`. Instance admin only. */
  getUsdaNutritionOverview(
    signal?: AbortSignal,
  ): Promise<UsdaNutritionOverview>;
  /** `POST /reference-data/imports/usda/download`. Queues official USDA CSV zips. */
  startUsdaDownload(
    datasets: UsdaDatasetId[],
    signal?: AbortSignal,
  ): Promise<UsdaQueuedBatch>;
  /** `POST /reference-data/imports/usda/upload`. Offline zip fallback. */
  uploadUsdaZip(
    file: Blob,
    datasetVersion?: string,
    signal?: AbortSignal,
  ): Promise<UsdaQueuedBatch>;
  /** `POST /reference-data/imports/usda/prune`. */
  pruneUsdaStaging(
    importId?: string,
    signal?: AbortSignal,
  ): Promise<UsdaPruneSummary>;
  /** `POST /reference-data/imports/:id/resume`. Queues a resume from a server path. */
  resumeUsdaImport(
    importId: string,
    path: string,
    signal?: AbortSignal,
  ): Promise<{ jobId: string; state: 'queued' }>;
  /** `POST /reference-data/imports/:id/resume/upload`. Resume with the original zip. */
  resumeUsdaUpload(
    importId: string,
    file: Blob,
    signal?: AbortSignal,
  ): Promise<UsdaQueuedBatch>;
  /** `POST /reference-data/imports/:id/resume/download`. Re-download the official zip. */
  resumeUsdaDownload(
    importId: string,
    signal?: AbortSignal,
  ): Promise<UsdaQueuedBatch>;
  /** `GET /reference-data/imports/cnf/overview`. Instance admin only. */
  getCnfNutritionOverview(signal?: AbortSignal): Promise<CnfNutritionOverview>;
  /** `POST /reference-data/imports/cnf/download`. Queues the official CNF 2026 ZIP. */
  startCnfDownload(signal?: AbortSignal): Promise<UsdaQueuedBatch>;
  /** `POST /reference-data/imports/cnf/upload`. Offline zip fallback. */
  uploadCnfZip(
    file: Blob,
    datasetVersion?: string,
    signal?: AbortSignal,
  ): Promise<UsdaQueuedBatch>;
  /** `POST /reference-data/imports/cnf/prune`. */
  pruneCnfStaging(
    importId?: string,
    signal?: AbortSignal,
  ): Promise<UsdaPruneSummary>;
  /** `GET /nutrition/linked-foods`. Instance admin only. */
  getLinkedFoodStatus(signal?: AbortSignal): Promise<LinkedFoodAdminStatus>;
  /** `POST /nutrition/linked-foods/rebuild`. */
  rebuildLinkedFoods(
    linkedFoodId?: string,
    signal?: AbortSignal,
  ): Promise<LinkedFoodQueuedRebuild>;
  /** `GET /nutrition/linked-foods/rebuild/:jobId`. */
  getLinkedFoodRebuildJob(
    jobId: string,
    signal?: AbortSignal,
  ): Promise<LinkedFoodRebuildJobStatus>;
  /** `PUT /nutrition/linked-foods/priority`. */
  setLinkedFoodPriority(
    priority: LinkedFoodSource[],
    signal?: AbortSignal,
  ): Promise<LinkedFoodAdminStatus>;
  /** `POST /nutrition/linked-foods/remove-source`. */
  removeLinkedFoodSource(
    source: LinkedFoodSource,
    signal?: AbortSignal,
  ): Promise<LinkedFoodAdminStatus>;
  /** `POST /nutrition/linked-foods/restore-source`. */
  restoreLinkedFoodSource(
    source: LinkedFoodSource,
    signal?: AbortSignal,
  ): Promise<LinkedFoodAdminStatus>;
}

export interface CreateApiClientOptions {
  baseUrl: string;
  fetch?: ApiFetch;
}

export function createApiClient(options: CreateApiClientOptions): ApiClient {
  const baseUrl = normalizeApiBaseUrl(options.baseUrl);
  const fetchImpl: ApiFetch =
    options.fetch ??
    ((input, init) => {
      return globalThis.fetch(input, init);
    });

  return {
    async listModules(signal?: AbortSignal): Promise<ModuleSummary[]> {
      const url = `${baseUrl}/modules`;
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        });
      } catch (error: unknown) {
        if (isAbortError(error)) {
          throw error;
        }
        throw new ApiClientError(`Could not reach the Vita API at ${url}.`, {
          status: null,
          url,
          cause: error,
        });
      }

      if (signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }

      if (!response.ok) {
        const detail = await readErrorDetail(response);
        throw new ApiClientError(
          `GET /modules failed (${response.status})${detail}.`,
          {
            status: response.status,
            url,
          },
        );
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch (error: unknown) {
        if (isAbortError(error)) {
          throw error;
        }
        throw new ApiClientError(
          'GET /modules returned a body that is not JSON.',
          {
            status: response.status,
            url,
            cause: error,
          },
        );
      }

      if (signal?.aborted) {
        throw new DOMException('The operation was aborted.', 'AbortError');
      }

      return parseModuleList(body, url, response.status);
    },

    async login(input: LoginInput, signal?: AbortSignal): Promise<AuthProfile> {
      const url = `${baseUrl}/auth/login`;
      const response = await send(fetchImpl, url, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          identifier: input.identifier,
          password: input.password,
        }),
        signal,
      });
      return readAuthProfile(response, url);
    },

    async logout(signal?: AbortSignal): Promise<void> {
      const url = `${baseUrl}/auth/logout`;
      const response = await send(fetchImpl, url, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      if (!response.ok) {
        const detail = await readErrorDetail(response);
        throw new ApiClientError(
          `POST /auth/logout failed (${response.status})${detail}.`,
          { status: response.status, url },
        );
      }
    },

    async me(signal?: AbortSignal): Promise<AuthProfile> {
      const url = `${baseUrl}/auth/me`;
      const response = await send(fetchImpl, url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return readAuthProfile(response, url);
    },

    async setupStatus(signal?: AbortSignal): Promise<SetupStatus> {
      const url = `${baseUrl}/setup/status`;
      const loaded = await readJson(fetchImpl, url, 'GET /setup/status', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseSetupStatus(loaded.body, url, loaded.status);
    },

    async setup(input: SetupInput, signal?: AbortSignal): Promise<SetupResult> {
      const url = `${baseUrl}/setup`;
      const loaded = await readJson(fetchImpl, url, 'POST /setup', {
        method: 'POST',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          displayName: input.displayName,
          householdName: input.householdName,
          email: input.email,
          username: input.username,
          password: input.password,
          locale: input.locale,
          unitSystem: input.unitSystem,
          volumeUnitSystem: input.volumeUnitSystem,
          weightUnitSystem: input.weightUnitSystem,
          lengthUnitSystem: input.lengthUnitSystem,
          unitDefaults: input.unitDefaults,
        }),
        signal,
      });
      return parseSetupResult(loaded.body, url, loaded.status);
    },

    async listUsers(signal?: AbortSignal): Promise<UserAccount[]> {
      const url = `${baseUrl}/users`;
      const loaded = await readJson(fetchImpl, url, 'GET /users', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseUserList(loaded.body, url, loaded.status);
    },

    async createUser(
      input: CreateUserInput,
      signal?: AbortSignal,
    ): Promise<CreatedUserResult> {
      const url = `${baseUrl}/users`;
      const loaded = await readJson(fetchImpl, url, 'POST /users', {
        method: 'POST',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          displayName: input.displayName,
          role: input.role,
          email: input.email,
          username: input.username,
          householdRole: input.householdRole,
          password: input.password,
        }),
        signal,
      });
      return parseCreatedUser(loaded.body, url, loaded.status);
    },

    async updateUser(
      id: string,
      input: UpdateUserInput,
      signal?: AbortSignal,
    ): Promise<UserAccount> {
      const url = `${baseUrl}/users/${encodeURIComponent(id)}`;
      const loaded = await readJson(fetchImpl, url, 'PATCH /users/:id', {
        method: 'PATCH',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify(input),
        signal,
      });
      return parseUserAccount(loaded.body, url, loaded.status, 'Updated user');
    },

    async deactivateUser(
      id: string,
      signal?: AbortSignal,
    ): Promise<UserAccount> {
      return postUserAction(fetchImpl, baseUrl, id, 'deactivate', signal);
    },

    async reactivateUser(
      id: string,
      signal?: AbortSignal,
    ): Promise<UserAccount> {
      return postUserAction(fetchImpl, baseUrl, id, 'reactivate', signal);
    },

    async resetUserPassword(
      id: string,
      input: ResetPasswordInput,
      signal?: AbortSignal,
    ): Promise<PasswordResetResult> {
      const url = `${baseUrl}/users/${encodeURIComponent(id)}/password`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /users/:id/password',
        {
          method: 'POST',
          headers: jsonHeaders(),
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ password: input.password }),
          signal,
        },
      );
      return parsePasswordReset(loaded.body, url, loaded.status);
    },

    async setModuleEnabled(
      id: string,
      enabled: boolean,
      signal?: AbortSignal,
    ): Promise<ModuleSummary> {
      const url = `${baseUrl}/modules/${encodeURIComponent(id)}`;
      if (!MODULE_ID.test(id)) {
        throw new ApiClientError(
          `Module id "${id}" must be lowercase kebab-case.`,
          { status: null, url },
        );
      }
      const loaded = await readJson(fetchImpl, url, 'PATCH /modules/:id', {
        method: 'PATCH',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({ enabled }),
        signal,
      });
      const summary = parseModuleSummary(
        loaded.body,
        url,
        loaded.status,
        'PATCH /modules/:id',
      );
      if (summary.id !== id) {
        throw new ApiClientError(
          `PATCH /modules/:id returned "${summary.id}" instead of "${id}".`,
          { status: loaded.status, url },
        );
      }
      return summary;
    },

    async getUnitSystem(signal?: AbortSignal): Promise<UnitSystemSettings> {
      const url = `${baseUrl}/settings/unit-system`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /settings/unit-system',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseUnitSystemSettings(loaded.body, url, loaded.status);
    },

    async setInstanceUnitSystem(
      unitSystem: UnitSystem,
      signal?: AbortSignal,
    ): Promise<UnitSystemSettings> {
      const url = `${baseUrl}/settings/unit-system`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'PATCH /settings/unit-system',
        {
          method: 'PATCH',
          headers: jsonHeaders(),
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ unitSystem }),
          signal,
        },
      );
      return parseUnitSystemSettings(loaded.body, url, loaded.status);
    },

    async getModuleUnitSystem(
      id: string,
      signal?: AbortSignal,
    ): Promise<ModuleUnitSystemDetail> {
      const url = moduleUnitSystemUrl(baseUrl, id);
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /settings/unit-system/modules/:id',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseModuleUnitSystem(loaded.body, url, loaded.status, id);
    },

    async setModuleUnitSystem(
      id: string,
      unitSystem: UnitSystem | null,
      signal?: AbortSignal,
    ): Promise<ModuleUnitSystemDetail> {
      const url = moduleUnitSystemUrl(baseUrl, id);
      const loaded = await readJson(
        fetchImpl,
        url,
        'PATCH /settings/unit-system/modules/:id',
        {
          method: 'PATCH',
          headers: jsonHeaders(),
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ unitSystem }),
          signal,
        },
      );
      return parseModuleUnitSystem(loaded.body, url, loaded.status, id);
    },

    async setInstanceUnitDefaults(
      input: InstanceUnitSystemInput,
      signal?: AbortSignal,
    ): Promise<UnitSystemSettings> {
      const url = `${baseUrl}/settings/unit-system`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'PATCH /settings/unit-system',
        {
          method: 'PATCH',
          headers: jsonHeaders(),
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(input),
          signal,
        },
      );
      return parseUnitSystemSettings(loaded.body, url, loaded.status);
    },

    async setModuleUnitDefaults(
      id: string,
      input: ModuleUnitSystemInput,
      signal?: AbortSignal,
    ): Promise<ModuleUnitSystemDetail> {
      const url = moduleUnitSystemUrl(baseUrl, id);
      const loaded = await readJson(
        fetchImpl,
        url,
        'PATCH /settings/unit-system/modules/:id',
        {
          method: 'PATCH',
          headers: jsonHeaders(),
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(input),
          signal,
        },
      );
      return parseModuleUnitSystem(loaded.body, url, loaded.status, id);
    },

    async createFood(
      input: CreateFoodInput,
      signal?: AbortSignal,
    ): Promise<FoodRecord> {
      const url = `${baseUrl}/foods`;
      const loaded = await readJson(fetchImpl, url, 'POST /foods', {
        method: 'POST',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify(input),
        signal,
      });
      return parseFoodRecord(loaded.body, url, loaded.status, 'POST /foods');
    },

    async searchFoods(
      input: FoodSearchQuery,
      signal?: AbortSignal,
    ): Promise<FoodSearchPage> {
      const url = foodSearchUrl(baseUrl, input);
      const loaded = await readJson(fetchImpl, url, 'GET /foods', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseFoodSearchPage(loaded.body, url, loaded.status);
    },

    async getFood(id: string, signal?: AbortSignal): Promise<FoodRecord> {
      const url = foodUrl(baseUrl, id);
      const loaded = await readJson(fetchImpl, url, 'GET /foods/:id', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseFoodRecord(loaded.body, url, loaded.status, 'GET /foods/:id');
    },

    async updateFood(
      id: string,
      input: UpdateFoodInput,
      signal?: AbortSignal,
    ): Promise<FoodRecord> {
      const url = foodUrl(baseUrl, id);
      const loaded = await readJson(fetchImpl, url, 'PATCH /foods/:id', {
        method: 'PATCH',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify(input),
        signal,
      });
      return parseFoodRecord(
        loaded.body,
        url,
        loaded.status,
        'PATCH /foods/:id',
      );
    },

    listCommands(signal?: AbortSignal): Promise<CommandSummary[]> {
      return fetchCommands({ baseUrl, fetchImpl }, signal);
    },
    matchCommands(
      query: string,
      signal?: AbortSignal,
    ): Promise<CommandMatchHit[]> {
      return fetchCommandMatches({ baseUrl, fetchImpl }, query, signal);
    },
    dispatchCommand(
      id: string,
      input: CommandDispatchInput,
      signal?: AbortSignal,
    ): Promise<CommandDispatchResponse> {
      return postCommand({ baseUrl, fetchImpl }, id, input, signal);
    },
    listWidgets(signal?: AbortSignal): Promise<WidgetSummary[]> {
      return fetchWidgets({ baseUrl, fetchImpl }, signal);
    },
    loadWidgetData(
      id: string,
      body: {
        config?: { [key: string]: string | number | boolean | null };
        configVersion?: number;
      },
      signal?: AbortSignal,
    ): Promise<WidgetDataResponse> {
      return postWidgetData({ baseUrl, fetchImpl }, id, body, signal);
    },
    searchRecords(
      query: string,
      signal?: AbortSignal,
    ): Promise<SearchResponse> {
      return fetchSearch({ baseUrl, fetchImpl }, query, signal);
    },
    readWorkspace(
      moduleId: string,
      signal?: AbortSignal,
    ): Promise<WorkspaceResponse> {
      return fetchWorkspace({ baseUrl, fetchImpl }, moduleId, signal);
    },
    writeWorkspace(
      moduleId: string,
      state: WorkspaceStateBody,
      signal?: AbortSignal,
    ): Promise<WorkspaceResponse> {
      return putWorkspace({ baseUrl, fetchImpl }, moduleId, state, signal);
    },
    listSampleNotes(signal?: AbortSignal): Promise<SampleNoteBody[]> {
      return fetchSampleNotes({ baseUrl, fetchImpl }, signal);
    },
    createSampleNote(
      input: CreateSampleNoteInput,
      signal?: AbortSignal,
    ): Promise<SampleNoteBody> {
      return postSampleNote({ baseUrl, fetchImpl }, input, signal);
    },

    async searchRecipes(
      input: RecipeSearchInput = {},
      signal?: AbortSignal,
    ): Promise<RecipeListResponse> {
      const url = recipeSearchUrl(baseUrl, input);
      const loaded = await readJson(fetchImpl, url, 'GET /recipes', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseRecipeList(loaded.body, url, loaded.status);
    },

    async getRecipe(id: string, signal?: AbortSignal): Promise<RecipeResponse> {
      const url = recipeUrl(baseUrl, id);
      const loaded = await readJson(fetchImpl, url, 'GET /recipes/:id', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseRecipe(loaded.body, url, loaded.status);
    },

    async getRecipeNutrition(
      id: string,
      input: RecipeNutritionQuery = {},
      signal?: AbortSignal,
    ): Promise<RecipeNutritionResponse> {
      const url = recipeNutritionUrl(baseUrl, id, input);
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /recipes/:id/nutrition',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseRecipeNutrition(loaded.body, url, loaded.status);
    },

    async createRecipe(
      input: RecipeWriteInput,
      signal?: AbortSignal,
    ): Promise<RecipeResponse> {
      const url = `${baseUrl}/recipes`;
      const loaded = await readJson(fetchImpl, url, 'POST /recipes', {
        method: 'POST',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify(input),
        signal,
      });
      return parseRecipe(loaded.body, url, loaded.status, 'POST /recipes');
    },

    async updateRecipe(
      id: string,
      input: RecipeWriteInput,
      signal?: AbortSignal,
    ): Promise<RecipeResponse> {
      const url = recipeUrl(baseUrl, id);
      const loaded = await readJson(fetchImpl, url, 'PATCH /recipes/:id', {
        method: 'PATCH',
        headers: jsonHeaders(),
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify(input),
        signal,
      });
      return parseRecipe(loaded.body, url, loaded.status, 'PATCH /recipes/:id');
    },

    async deleteRecipe(id: string, signal?: AbortSignal): Promise<void> {
      const url = recipeUrl(baseUrl, id);
      await readEmpty(fetchImpl, url, 'DELETE /recipes/:id', {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
    },

    async attachRecipePhoto(
      id: string,
      file: Blob,
      signal?: AbortSignal,
    ): Promise<RecipeResponse> {
      const url = recipePhotoUrl(baseUrl, id);
      const body = new FormData();
      body.append('file', file, recipePhotoFilename(file));
      const loaded = await readJson(fetchImpl, url, 'POST /recipes/:id/photo', {
        method: 'POST',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body,
        signal,
      });
      return parseRecipe(
        loaded.body,
        url,
        loaded.status,
        'POST /recipes/:id/photo',
      );
    },

    async removeRecipePhoto(
      id: string,
      signal?: AbortSignal,
    ): Promise<RecipeResponse> {
      const url = recipePhotoUrl(baseUrl, id);
      const loaded = await readJson(
        fetchImpl,
        url,
        'DELETE /recipes/:id/photo',
        {
          method: 'DELETE',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseRecipe(
        loaded.body,
        url,
        loaded.status,
        'DELETE /recipes/:id/photo',
      );
    },

    async deleteFood(id: string, signal?: AbortSignal): Promise<FoodRecord> {
      const url = foodUrl(baseUrl, id);
      const loaded = await readJson(fetchImpl, url, 'DELETE /foods/:id', {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseFoodRecord(
        loaded.body,
        url,
        loaded.status,
        'DELETE /foods/:id',
      );
    },

    async getSetting(
      key: string,
      signal?: AbortSignal,
    ): Promise<ResolvedSetting> {
      const url = settingUrl(baseUrl, key);
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /settings/values/:key',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseResolvedSetting(
        loaded.body,
        url,
        loaded.status,
        'GET /settings/values/:key',
      );
    },

    async setSetting(
      key: string,
      value: JsonValue,
      signal?: AbortSignal,
    ): Promise<ResolvedSetting> {
      const url = settingUrl(baseUrl, key);
      const loaded = await readJson(
        fetchImpl,
        url,
        'PUT /settings/values/:key',
        {
          method: 'PUT',
          headers: jsonHeaders(),
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ value }),
          signal,
        },
      );
      const resolved = parseResolvedSetting(
        loaded.body,
        url,
        loaded.status,
        'PUT /settings/values/:key',
      );
      if (resolved.key !== key) {
        throw new ApiClientError(
          `PUT /settings/values/:key returned "${resolved.key}" instead of "${key}".`,
          { status: loaded.status, url },
        );
      }
      return resolved;
    },

    async listAuditHistory(
      signal?: AbortSignal,
    ): Promise<AuditHistoryResponse> {
      const url = `${baseUrl}/audit/history`;
      const loaded = await readJson(fetchImpl, url, 'GET /audit/history', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseAuditHistory(loaded.body, url, loaded.status);
    },

    async resolveAuditResource(
      eventId: string,
      signal?: AbortSignal,
    ): Promise<AuditNavigationDescriptor> {
      const url = `${baseUrl}/audit/events/${encodeURIComponent(eventId)}/resource`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /audit/events/:id/resource',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseAuditNavigation(loaded.body, url, loaded.status);
    },

    async getNutritionDataSources(
      signal?: AbortSignal,
    ): Promise<NutritionDataSourcesResponse> {
      const url = `${baseUrl}/nutrition/sources`;
      const loaded = await readJson(fetchImpl, url, 'GET /nutrition/sources', {
        method: 'GET',
        headers: { Accept: 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        signal,
      });
      return parseNutritionDataSources(loaded.body, url, loaded.status);
    },

    async getUsdaNutritionOverview(
      signal?: AbortSignal,
    ): Promise<UsdaNutritionOverview> {
      const url = `${baseUrl}/reference-data/imports/usda/overview`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /reference-data/imports/usda/overview',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseUsdaOverview(loaded.body, url, loaded.status);
    },

    async startUsdaDownload(
      datasets: UsdaDatasetId[],
      signal?: AbortSignal,
    ): Promise<UsdaQueuedBatch> {
      const url = `${baseUrl}/reference-data/imports/usda/download`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/usda/download',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ datasets }),
          signal,
        },
      );
      return parseUsdaQueuedBatch(loaded.body, url, loaded.status);
    },

    async uploadUsdaZip(
      file: Blob,
      datasetVersion?: string,
      signal?: AbortSignal,
    ): Promise<UsdaQueuedBatch> {
      const url = `${baseUrl}/reference-data/imports/usda/upload`;
      const body = new FormData();
      body.append('file', file);
      if (datasetVersion !== undefined && datasetVersion.trim() !== '') {
        body.append('datasetVersion', datasetVersion.trim());
      }
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/usda/upload',
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body,
          signal,
        },
      );
      return parseUsdaQueuedBatch(loaded.body, url, loaded.status);
    },

    async pruneUsdaStaging(
      importId?: string,
      signal?: AbortSignal,
    ): Promise<UsdaPruneSummary> {
      const url = `${baseUrl}/reference-data/imports/usda/prune`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/usda/prune',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(importId === undefined ? {} : { importId }),
          signal,
        },
      );
      return parseUsdaPrune(loaded.body, url, loaded.status);
    },

    async resumeUsdaImport(
      importId: string,
      path: string,
      signal?: AbortSignal,
    ): Promise<{ jobId: string; state: 'queued' }> {
      const url = `${baseUrl}/reference-data/imports/${importId}/resume`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/:id/resume',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ path }),
          signal,
        },
      );
      const record = loaded.body as { jobId?: unknown; state?: unknown };
      if (typeof record.jobId !== 'string' || record.state !== 'queued') {
        throw new Error('USDA resume did not return a queued job.');
      }
      return { jobId: record.jobId, state: 'queued' };
    },

    async resumeUsdaUpload(
      importId: string,
      file: Blob,
      signal?: AbortSignal,
    ): Promise<UsdaQueuedBatch> {
      const url = `${baseUrl}/reference-data/imports/${importId}/resume/upload`;
      const body = new FormData();
      body.append('file', file);
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/:id/resume/upload',
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body,
          signal,
        },
      );
      return parseUsdaQueuedBatch(loaded.body, url, loaded.status);
    },

    async resumeUsdaDownload(
      importId: string,
      signal?: AbortSignal,
    ): Promise<UsdaQueuedBatch> {
      const url = `${baseUrl}/reference-data/imports/${importId}/resume/download`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/:id/resume/download',
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseUsdaQueuedBatch(loaded.body, url, loaded.status);
    },

    async getCnfNutritionOverview(
      signal?: AbortSignal,
    ): Promise<CnfNutritionOverview> {
      const url = `${baseUrl}/reference-data/imports/cnf/overview`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /reference-data/imports/cnf/overview',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseCnfOverview(loaded.body, url, loaded.status);
    },

    async startCnfDownload(signal?: AbortSignal): Promise<UsdaQueuedBatch> {
      const url = `${baseUrl}/reference-data/imports/cnf/download`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/cnf/download',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ dataset: 'cnf_2026' }),
          signal,
        },
      );
      return parseUsdaQueuedBatch(loaded.body, url, loaded.status);
    },

    async uploadCnfZip(
      file: Blob,
      datasetVersion?: string,
      signal?: AbortSignal,
    ): Promise<UsdaQueuedBatch> {
      const url = `${baseUrl}/reference-data/imports/cnf/upload`;
      const body = new FormData();
      body.append('file', file);
      if (datasetVersion !== undefined && datasetVersion.trim() !== '') {
        body.append('datasetVersion', datasetVersion.trim());
      }
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/cnf/upload',
        {
          method: 'POST',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          body,
          signal,
        },
      );
      return parseUsdaQueuedBatch(loaded.body, url, loaded.status);
    },

    async pruneCnfStaging(
      importId?: string,
      signal?: AbortSignal,
    ): Promise<UsdaPruneSummary> {
      const url = `${baseUrl}/reference-data/imports/cnf/prune`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /reference-data/imports/cnf/prune',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(importId === undefined ? {} : { importId }),
          signal,
        },
      );
      return parseUsdaPrune(loaded.body, url, loaded.status);
    },

    async getLinkedFoodStatus(
      signal?: AbortSignal,
    ): Promise<LinkedFoodAdminStatus> {
      const url = `${baseUrl}/nutrition/linked-foods`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /nutrition/linked-foods',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseLinkedFoodAdminStatus(loaded.body, url, loaded.status);
    },

    async rebuildLinkedFoods(
      linkedFoodId?: string,
      signal?: AbortSignal,
    ): Promise<LinkedFoodQueuedRebuild> {
      const url = `${baseUrl}/nutrition/linked-foods/rebuild`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /nutrition/linked-foods/rebuild',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify(
            linkedFoodId === undefined ? {} : { linkedFoodId },
          ),
          signal,
        },
      );
      return parseLinkedFoodQueuedRebuild(loaded.body, url, loaded.status);
    },

    async getLinkedFoodRebuildJob(
      jobId: string,
      signal?: AbortSignal,
    ): Promise<LinkedFoodRebuildJobStatus> {
      const url = `${baseUrl}/nutrition/linked-foods/rebuild/${encodeURIComponent(jobId)}`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'GET /nutrition/linked-foods/rebuild/:jobId',
        {
          method: 'GET',
          headers: { Accept: 'application/json' },
          credentials: 'include',
          cache: 'no-store',
          signal,
        },
      );
      return parseLinkedFoodRebuildJobStatus(loaded.body, url, loaded.status);
    },

    async setLinkedFoodPriority(
      priority: LinkedFoodSource[],
      signal?: AbortSignal,
    ): Promise<LinkedFoodAdminStatus> {
      const url = `${baseUrl}/nutrition/linked-foods/priority`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'PUT /nutrition/linked-foods/priority',
        {
          method: 'PUT',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ priority }),
          signal,
        },
      );
      return parseLinkedFoodAdminStatus(loaded.body, url, loaded.status);
    },

    async removeLinkedFoodSource(
      source: LinkedFoodSource,
      signal?: AbortSignal,
    ): Promise<LinkedFoodAdminStatus> {
      const url = `${baseUrl}/nutrition/linked-foods/remove-source`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /nutrition/linked-foods/remove-source',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ source }),
          signal,
        },
      );
      return parseLinkedFoodAdminStatus(loaded.body, url, loaded.status);
    },

    async restoreLinkedFoodSource(
      source: LinkedFoodSource,
      signal?: AbortSignal,
    ): Promise<LinkedFoodAdminStatus> {
      const url = `${baseUrl}/nutrition/linked-foods/restore-source`;
      const loaded = await readJson(
        fetchImpl,
        url,
        'POST /nutrition/linked-foods/restore-source',
        {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          cache: 'no-store',
          body: JSON.stringify({ source }),
          signal,
        },
      );
      return parseLinkedFoodAdminStatus(loaded.body, url, loaded.status);
    },
    ...createPantryClient({ baseUrl, fetchImpl }),
    ...createMealPlanClient({ baseUrl, fetchImpl }),
    ...createShoppingClient({ baseUrl, fetchImpl }),
    ...createHouseholdClient({ baseUrl, fetchImpl }),
    ...createFoodLogClient({ baseUrl, fetchImpl }),
  };
}

const FOOD_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function foodSearchUrl(baseUrl: string, input: FoodSearchQuery): string {
  const params = new URLSearchParams();
  params.set('q', input.q);
  if (input.source !== undefined) {
    params.set('source', input.source);
  }
  if (input.limit !== undefined) {
    params.set('limit', String(input.limit));
  }
  if (input.offset !== undefined) {
    params.set('offset', String(input.offset));
  }
  if (input.householdId !== undefined) {
    params.set('householdId', input.householdId);
  }
  return `${baseUrl}/foods?${params.toString()}`;
}

function foodUrl(baseUrl: string, id: string): string {
  if (!FOOD_ID.test(id)) {
    throw new ApiClientError(`Food id "${id}" must be a UUID.`, {
      status: null,
      url: `${baseUrl}/foods/${id}`,
    });
  }
  return `${baseUrl}/foods/${encodeURIComponent(id)}`;
}

function moduleUnitSystemUrl(baseUrl: string, id: string): string {
  if (!MODULE_ID.test(id)) {
    throw new ApiClientError(
      `Module id "${id}" must be lowercase kebab-case.`,
      { status: null, url: `${baseUrl}/settings/unit-system/modules/${id}` },
    );
  }
  return `${baseUrl}/settings/unit-system/modules/${encodeURIComponent(id)}`;
}

function jsonHeaders(): Record<string, string> {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
}

async function postUserAction(
  fetchImpl: ApiFetch,
  baseUrl: string,
  id: string,
  action: 'deactivate' | 'reactivate',
  signal: AbortSignal | undefined,
): Promise<UserAccount> {
  const url = `${baseUrl}/users/${encodeURIComponent(id)}/${action}`;
  const label = `POST /users/:id/${action}`;
  const loaded = await readJson(fetchImpl, url, label, {
    method: 'POST',
    headers: { Accept: 'application/json' },
    credentials: 'include',
    cache: 'no-store',
    signal,
  });
  return parseUserAccount(loaded.body, url, loaded.status, label);
}

function recipePhotoFilename(file: Blob): string {
  if (
    'name' in file &&
    typeof file.name === 'string' &&
    file.name.trim() !== ''
  ) {
    return file.name;
  }
  return 'recipe-photo';
}

async function readEmpty(
  fetchImpl: ApiFetch,
  url: string,
  label: string,
  init: RequestInit,
): Promise<void> {
  const response = await send(fetchImpl, url, init);
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new ApiClientError(`${label} failed (${response.status})${detail}.`, {
      status: response.status,
      url,
    });
  }
}

async function readJson(
  fetchImpl: ApiFetch,
  url: string,
  label: string,
  init: RequestInit,
): Promise<{ body: unknown; status: number }> {
  const response = await send(fetchImpl, url, init);
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    throw new ApiClientError(`${label} failed (${response.status})${detail}.`, {
      status: response.status,
      url,
    });
  }

  try {
    return { body: await response.json(), status: response.status };
  } catch (error: unknown) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiClientError(`${label} returned a body that is not JSON.`, {
      status: response.status,
      url,
      cause: error,
    });
  }
}

async function send(
  fetchImpl: ApiFetch,
  url: string,
  init: RequestInit,
): Promise<Response> {
  try {
    return await fetchImpl(url, init);
  } catch (error: unknown) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiClientError(`Could not reach the Vita API at ${url}.`, {
      status: null,
      url,
      cause: error,
    });
  }
}

async function readAuthProfile(
  response: Response,
  url: string,
): Promise<AuthProfile> {
  if (!response.ok) {
    const detail = await readErrorDetail(response);
    const route = url.endsWith('/auth/me')
      ? 'GET /auth/me'
      : 'POST /auth/login';
    throw new ApiClientError(`${route} failed (${response.status})${detail}.`, {
      status: response.status,
      url,
    });
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch (error: unknown) {
    if (isAbortError(error)) {
      throw error;
    }
    throw new ApiClientError('Auth response was not JSON.', {
      status: response.status,
      url,
      cause: error,
    });
  }
  return parseAuthProfile(body, url, response.status);
}

function parseModuleList(
  value: unknown,
  url: string,
  status: number,
): ModuleSummary[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError('GET /modules did not return a list.', {
      status,
      url,
    });
  }

  const modules: ModuleSummary[] = [];
  const seen = new Set<string>();
  for (let index = 0; index < value.length; index += 1) {
    const summary = parseModuleSummary(
      value[index],
      url,
      status,
      `GET /modules item ${index}`,
    );
    if (seen.has(summary.id)) {
      throw new ApiClientError(
        `GET /modules listed "${summary.id}" more than once.`,
        { status, url },
      );
    }
    seen.add(summary.id);
    modules.push(summary);
  }
  return modules;
}

function parseModuleSummary(
  value: unknown,
  url: string,
  status: number,
  label: string,
): ModuleSummary {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiClientError(`${label} must be an object.`, {
      status,
      url,
    });
  }

  const record = value as Record<string, unknown>;
  const id = requiredString(record, 'id', label, url, status);
  if (!MODULE_ID.test(id)) {
    throw new ApiClientError(
      `${label} id "${id}" must be lowercase kebab-case.`,
      { status, url },
    );
  }

  const name = requiredString(record, 'name', label, url, status);
  const description = requiredString(record, 'description', label, url, status);
  const version = requiredString(record, 'version', label, url, status);
  if (!MODULE_VERSION.test(version)) {
    throw new ApiClientError(
      `${label} version "${version}" must be major.minor.patch.`,
      { status, url },
    );
  }

  if (typeof record.enabled !== 'boolean') {
    throw new ApiClientError(`${label} enabled must be a boolean.`, {
      status,
      url,
    });
  }

  const summary: ModuleSummary = {
    id,
    name,
    description,
    version,
    permissions: parsePermissions(record.permissions, label, url, status),
    enabled: record.enabled,
  };
  if (typeof record.icon === 'string' && record.icon.trim() !== '') {
    summary.icon = record.icon;
  }
  const categories = optionalStringList(record.categories);
  if (categories !== undefined) {
    summary.categories = categories;
  }
  const aliases = optionalStringList(record.aliases);
  if (aliases !== undefined) {
    summary.aliases = aliases;
  }
  const routes = optionalRoutes(record.routes, label, url, status);
  if (routes !== undefined) {
    summary.routes = routes;
  }
  const settings = optionalSettings(record.settings, label, url, status);
  if (settings !== undefined) {
    summary.settings = settings;
  }
  return summary;
}

function optionalStringList(value: unknown): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    return undefined;
  }
  return value.filter((entry): entry is string => typeof entry === 'string');
}

function optionalRoutes(
  value: unknown,
  label: string,
  url: string,
  status: number,
): ModuleSummary['routes'] {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new ApiClientError(`${label} routes must be an array.`, {
      status,
      url,
    });
  }
  return value.map((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new ApiClientError(`${label} route must be an object.`, {
        status,
        url,
      });
    }
    const route = entry as Record<string, unknown>;
    return {
      id: typeof route.id === 'string' ? route.id : '',
      path: typeof route.path === 'string' ? route.path : '',
      label: typeof route.label === 'string' ? route.label : '',
      aliases: optionalStringList(route.aliases) ?? [],
    };
  });
}

function optionalSettings(
  value: unknown,
  label: string,
  url: string,
  status: number,
): ModuleSummary['settings'] {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new ApiClientError(`${label} settings must be an array.`, {
      status,
      url,
    });
  }
  return value.map((entry) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new ApiClientError(`${label} setting must be an object.`, {
        status,
        url,
      });
    }
    const setting = entry as Record<string, unknown>;
    return {
      key: typeof setting.key === 'string' ? setting.key : '',
      description:
        typeof setting.description === 'string' ? setting.description : '',
      scope: typeof setting.scope === 'string' ? setting.scope : '',
    };
  });
}

function requiredString(
  record: Record<string, unknown>,
  key: 'id' | 'name' | 'description' | 'version',
  label: string,
  url: string,
  status: number,
): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiClientError(`${label} ${key} must be a non-empty string.`, {
      status,
      url,
    });
  }
  return value;
}

function parsePermissions(
  value: unknown,
  label: string,
  url: string,
  status: number,
): string[] {
  if (!Array.isArray(value)) {
    throw new ApiClientError(
      `${label} permissions must be an array of strings.`,
      { status, url },
    );
  }

  const permissions: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || entry.trim() === '') {
      throw new ApiClientError(
        `${label} permissions must be an array of strings.`,
        { status, url },
      );
    }
    permissions.push(entry);
  }
  return permissions;
}

async function readErrorDetail(response: Response): Promise<string> {
  let text: string;
  try {
    text = await response.text();
  } catch {
    return '';
  }

  const trimmed = text.trim();
  if (trimmed === '') {
    return '';
  }

  try {
    const parsed: unknown = JSON.parse(trimmed);
    const message = nestMessage(parsed);
    if (message !== undefined) {
      return `: ${redactSecrets(message)}`;
    }
  } catch {
    // The body is not JSON. Fall through to a clipped plain-text detail.
  }

  const clipped = redactSecrets(trimmed).slice(0, 200);
  return `: ${clipped}`;
}

function nestMessage(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null || !('message' in value)) {
    return undefined;
  }
  const message = value.message;
  if (typeof message === 'string' && message.trim() !== '') {
    return message.trim();
  }
  if (Array.isArray(message)) {
    const parts = message.filter(
      (entry): entry is string =>
        typeof entry === 'string' && entry.trim() !== '',
    );
    if (parts.length > 0) {
      return parts.join(', ');
    }
  }
  return undefined;
}

function redactSecrets(value: string): string {
  return value.replace(CONNECTION_URL, (_match, scheme: string) => {
    return `${scheme.toLowerCase()}://***`;
  });
}
