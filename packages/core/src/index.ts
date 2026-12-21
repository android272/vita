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
  SetupInput,
  UpdateUserInput,
} from './api-client.js';
export { createApiHealthReport, createHealthStatus } from './health.js';
export { isUserRole } from '@vita/types';
export type {
  ApiHealthReport,
  AuthProfile,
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
  ResolvedSetting,
  SettingDeclarationScope,
  SettingSource,
  SetupResult,
  UnitDimensionDefaults,
  UnitDimensionOverrides,
  UnitSystem,
  UnitSystemSettings,
  UserAccount,
  UserRole,
} from '@vita/types';
