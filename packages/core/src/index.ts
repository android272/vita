export { normalizeApiBaseUrl, readApiBaseUrl } from './api-base-url.js';
export { ApiClientError, createApiClient, isAbortError } from './api-client.js';
export type {
  ApiClient,
  ApiFetch,
  CreateUserInput,
  LoginInput,
  ResetPasswordInput,
  InstanceUnitSystemInput,
  ModuleUnitSystemInput,
  RecipeNutritionQuery,
  RecipeSearchInput,
  SetupInput,
  UpdateUserInput,
} from './api-client.js';
export type {
  CommandDispatchInput,
  CreateSampleNoteInput,
  SampleNoteBody,
} from './platform-api.js';
export { createApiHealthReport, createHealthStatus } from './health.js';
export {
  NUTRITION_CALCULATION_STATUSES,
  NUTRITION_INGREDIENT_STATUSES,
  NUTRITION_ISSUE_CODES,
  calculateRecipeNutrition,
} from './nutrition.js';
export type {
  NutritionCalculationInput,
  NutritionCalculationIssue,
  NutritionCalculationResult,
  NutritionCalculationStatus,
  NutritionFoodInput,
  NutritionIngredientInput,
  NutritionIngredientOutcome,
  NutritionIngredientStatus,
  NutritionIssueCode,
  NutritionNutrientInput,
  NutritionNutrientTotal,
  NutritionPortionInput,
} from './nutrition.js';
export { InvalidServingsScaleError, scaleServings } from './servings.js';
export type {
  ScaleServingsInput,
  ScaleServingsResult,
  ScaledServingsLine,
  ServingsScaleLine,
} from './servings.js';
export { isUserRole } from '@vita/types';
export type {
  ApiHealthReport,
  AuthProfile,
  CommandDispatchResponse,
  CommandSummary,
  CreateFoodInput,
  CreatedUserResult,
  FoodRecord,
  HealthStatus,
  UpdateFoodInput,
  ModuleSummary,
  ModuleUnitSystemDetail,
  ModuleUnitSystemSetting,
  PasswordResetResult,
  JsonValue,
  RecipeIngredientInput,
  RecipeIngredientResponse,
  RecipeListResponse,
  RecipeNutritionIssue,
  RecipeNutritionResponse,
  RecipePhoto,
  RecipeResponse,
  RecipeStepInput,
  RecipeWriteInput,
  ResolvedSetting,
  SearchResponse,
  SettingDeclarationScope,
  SettingSource,
  SetupResult,
  UnitDimensionDefaults,
  UnitDimensionOverrides,
  UnitSystem,
  UnitSystemSettings,
  UserAccount,
  UserRole,
  WidgetDataResponse,
  WidgetSummary,
  WorkspaceResponse,
  WorkspaceStateBody,
} from '@vita/types';
