export { normalizeApiBaseUrl, readApiBaseUrl } from './api-base-url.js';
export { ApiClientError, createApiClient, isAbortError } from './api-client.js';
export type {
  ApiClient,
  ApiFetch,
  CreateUserInput,
  LoginInput,
  ResetPasswordInput,
  SetupInput,
  UpdateUserInput,
} from './api-client.js';
export { createApiHealthReport, createHealthStatus } from './health.js';
export type { ApiHealthReport, HealthStatus, ModuleSummary } from '@vita/types';
