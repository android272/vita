import { Injectable, Logger, Optional } from '@nestjs/common';
import {
  copyJsonObject,
  type JsonObject,
  type PermissionResource,
  type RecordOwnership,
  type RecordSensitivity,
} from '@vita/contracts';
import { AuditService } from '../audit/audit.service.js';
import { userActor } from '../audit/audit-types.js';
import { isSensitive } from '../sensitivity/sensitivity-rule.js';
import type {
  WidgetDataResponse,
  WidgetDataState,
  WidgetSummary,
} from '@vita/types';
import {
  AuthorizationDeniedError,
  type AuthorizationDecision,
} from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import { sameHouseholdId } from '../authorization/client-household.js';
import {
  FieldSchemaError,
  FieldValueError,
  parseFieldObject,
  type CompiledFieldSchema,
} from '../platform/field-schema.js';
import { redactSecrets } from '../platform/platform-http.js';
import { WidgetNotFoundError } from './widget-errors.js';
import { WidgetRegistry } from './widget-registry.service.js';
import type {
  WidgetCandidate,
  WidgetProviderRegistration,
  WidgetProviderResult,
} from './widget-types.js';

const RESTRICTED = 'This widget is not available.';
const LOAD_ERROR = 'This widget could not be loaded.';

export interface WidgetDataRequest {
  config: unknown;
  configVersion: unknown;
  configProvided: boolean;
  clientHouseholdId?: string;
}

/**
 * Lists widgets and loads provider data.
 * A disabled module is absent. Rows, titles, snippets, and counts the caller
 * cannot access are omitted, including another household.
 */
@Injectable()
export class WidgetService {
  private readonly logger = new Logger(WidgetService.name);

  constructor(
    private readonly registry: WidgetRegistry,
    private readonly authorization: AuthorizationService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async list(
    principal: AuthorizationPrincipal,
    clientHouseholdId?: string,
  ): Promise<WidgetSummary[]> {
    const visible: WidgetSummary[] = [];
    for (const provider of this.registry.list()) {
      const decision = await this.authorize(
        principal,
        provider,
        clientHouseholdId,
      );
      if (!decision.allowed) {
        continue;
      }
      visible.push(toSummary(provider));
    }
    visible.sort((left, right) => left.id.localeCompare(right.id));
    return visible;
  }

  async data(
    principal: AuthorizationPrincipal,
    id: string,
    request: WidgetDataRequest,
  ): Promise<WidgetDataResponse> {
    const provider = this.registry.find(id);
    if (provider === undefined) {
      throw new WidgetNotFoundError(id);
    }
    const decision = await this.authorize(
      principal,
      provider,
      request.clientHouseholdId,
    );
    if (!decision.allowed) {
      if (
        decision.reason === 'module-disabled' ||
        decision.reason === 'module-not-registered' ||
        decision.reason === 'unauthenticated'
      ) {
        throw new AuthorizationDeniedError(decision);
      }
      return restricted(provider);
    }

    const resolved = resolveConfig(
      provider,
      this.registry.schemaFor(id),
      request,
    );
    let result: WidgetProviderResult;
    try {
      result = await provider.provide({
        principal,
        config: resolved.config,
      });
    } catch (error: unknown) {
      this.logger.error(
        `Widget ${id} data provider failed: ${redactSecrets(errorText(error))}`,
      );
      return base(provider, 'error', [], LOAD_ERROR, resolved);
    }
    return this.present(principal, provider, result, resolved, request);
  }

  private async present(
    principal: AuthorizationPrincipal,
    provider: WidgetProviderRegistration,
    result: WidgetProviderResult,
    resolved: ResolvedConfig,
    request: WidgetDataRequest,
  ): Promise<WidgetDataResponse> {
    const state = result.state;
    if (
      state !== 'loading' &&
      state !== 'empty' &&
      state !== 'error' &&
      state !== 'ready'
    ) {
      this.logger.error(
        `Widget ${provider.contract.id} returned an unknown state.`,
      );
      return base(provider, 'error', [], LOAD_ERROR, resolved);
    }
    const candidates = Array.isArray(result.rows) ? result.rows : [];
    if (state !== 'ready') {
      const secrets = secretTexts(candidates);
      const message =
        state === 'error'
          ? safeMessage(result.message, secrets)
          : optionalNote(result.message, secrets);
      return base(provider, state, [], message, resolved);
    }

    const rows: WidgetDataResponse['rows'] = [];
    for (const candidate of candidates) {
      const row = readCandidate(candidate);
      if (row === null) {
        this.logger.error(
          `Widget ${provider.contract.id} returned a row that is not a record.`,
        );
        return base(provider, 'error', [], LOAD_ERROR, resolved);
      }
      if (!sameHouseholdId(row.householdId, principal.activeHouseholdId)) {
        continue;
      }
      if (needsRecordCheck(row)) {
        if (row.resource === undefined) {
          continue;
        }
        const rowDecision = await this.authorize(
          principal,
          provider,
          request.clientHouseholdId,
          row.resource,
          row.ownership,
          row.sensitivity,
        );
        if (!rowDecision.allowed) {
          continue;
        }
      }
      await this.recordSensitiveRow(principal, provider, row);
      rows.push({ id: row.id, title: row.title, snippet: row.snippet });
    }
    const note = optionalNote(result.message, secretTexts(candidates));
    if (rows.length === 0) {
      return base(provider, 'empty', [], note, resolved);
    }
    return base(provider, 'ready', rows, note, resolved);
  }

  private authorize(
    principal: AuthorizationPrincipal,
    provider: WidgetProviderRegistration,
    clientHouseholdId: string | undefined,
    resource?: PermissionResource,
    ownership?: RecordOwnership,
    sensitivity?: RecordSensitivity,
  ): Promise<AuthorizationDecision> {
    return this.authorization.authorizeWidget(principal, {
      moduleId: provider.moduleId,
      permission: provider.contract.permission,
      ...(resource === undefined ? {} : { resource }),
      ...(ownership === undefined ? {} : { ownership }),
      ...(sensitivity === undefined ? {} : { sensitivity }),
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
  }

  private async recordSensitiveRow(
    principal: AuthorizationPrincipal,
    provider: WidgetProviderRegistration,
    row: ReadRow,
  ): Promise<void> {
    if (
      this.audit === undefined ||
      principal.userId === null ||
      !isSensitive(row.sensitivity)
    ) {
      return;
    }
    await this.audit.recordRead({
      actor: userActor(principal.userId),
      resourceType: provider.contract.id,
      resourceId: row.id,
      moduleId: provider.moduleId,
      householdId: principal.activeHouseholdId,
      ownerUserId: row.ownerUserId ?? null,
      sensitivity: 'SENSITIVE',
      readKind: 'sensitive',
    });
  }
}

function needsRecordCheck(row: ReadRow): boolean {
  return (
    row.resource !== undefined ||
    row.ownership !== undefined ||
    isSensitive(row.sensitivity)
  );
}

interface ResolvedConfig {
  config: JsonObject;
  discarded: boolean;
}

function resolveConfig(
  provider: WidgetProviderRegistration,
  schema: CompiledFieldSchema,
  request: WidgetDataRequest,
): ResolvedConfig {
  const fallback = copyJsonObject(provider.contract.defaultConfig);
  if (!request.configProvided) {
    return { config: fallback, discarded: false };
  }
  if (request.configVersion !== provider.contract.configVersion) {
    return { config: fallback, discarded: true };
  }
  try {
    const parsed = parseFieldObject(
      schema,
      request.config,
      `Widget ${provider.contract.id} config`,
    );
    if (parsed.missing.length > 0) {
      return { config: fallback, discarded: true };
    }
    return { config: parsed.value, discarded: false };
  } catch (error: unknown) {
    if (error instanceof FieldValueError || error instanceof FieldSchemaError) {
      return { config: fallback, discarded: true };
    }
    throw error;
  }
}

function restricted(provider: WidgetProviderRegistration): WidgetDataResponse {
  return base(provider, 'restricted', [], RESTRICTED, {
    config: copyJsonObject(provider.contract.defaultConfig),
    discarded: false,
  });
}

function base(
  provider: WidgetProviderRegistration,
  state: WidgetDataState,
  rows: WidgetDataResponse['rows'],
  message: string | null,
  resolved: ResolvedConfig,
): WidgetDataResponse {
  return {
    id: provider.contract.id,
    moduleId: provider.moduleId,
    state,
    rows,
    message,
    config: resolved.config,
    configVersion: provider.contract.configVersion,
    configDiscarded: resolved.discarded,
  };
}

function toSummary(provider: WidgetProviderRegistration): WidgetSummary {
  const widget = provider.contract;
  return {
    id: widget.id,
    moduleId: provider.moduleId,
    title: widget.title,
    description: widget.description,
    icon: widget.icon,
    sizes: [...widget.sizes],
    configSchema: copyJsonObject(widget.configSchema),
    defaultConfig: copyJsonObject(widget.defaultConfig),
    configVersion: widget.configVersion,
    permission: widget.permission,
  };
}

interface ReadRow {
  id: string;
  title: string;
  snippet: string | null;
  householdId: string | null;
  resource?: PermissionResource;
  ownership?: RecordOwnership;
  sensitivity?: RecordSensitivity;
  ownerUserId?: string | null;
}

function readCandidate(candidate: WidgetCandidate): ReadRow | null {
  if (candidate === null || typeof candidate !== 'object') {
    return null;
  }
  if (!isId(candidate.id) || !isTitle(candidate.title)) {
    return null;
  }
  if (
    candidate.snippet !== undefined &&
    typeof candidate.snippet !== 'string'
  ) {
    return null;
  }
  if (
    candidate.householdId !== null &&
    typeof candidate.householdId !== 'string'
  ) {
    return null;
  }
  const resource = candidate.resource;
  if (resource !== undefined && !isResource(resource)) {
    return null;
  }
  return {
    id: candidate.id,
    title: candidate.title,
    snippet: candidate.snippet ?? null,
    householdId: candidate.householdId,
    ...(resource === undefined ? {} : { resource }),
    ...(candidate.ownership === undefined
      ? {}
      : { ownership: candidate.ownership }),
    ...(candidate.sensitivity === undefined
      ? {}
      : { sensitivity: candidate.sensitivity }),
    ...(candidate.ownerUserId === undefined
      ? {}
      : { ownerUserId: candidate.ownerUserId }),
  };
}

function isResource(value: PermissionResource): boolean {
  return (
    typeof value.type === 'string' &&
    value.type.trim() !== '' &&
    typeof value.id === 'string' &&
    value.id.trim() !== ''
  );
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isTitle(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function secretTexts(rows: readonly WidgetCandidate[]): string[] {
  const secrets: string[] = [];
  for (const row of rows) {
    if (row !== null && typeof row === 'object') {
      if (typeof row.title === 'string') {
        secrets.push(row.title);
      }
      if (typeof row.snippet === 'string') {
        secrets.push(row.snippet);
      }
    }
  }
  return secrets;
}

function optionalNote(
  message: string | undefined,
  secrets: readonly string[],
): string | null {
  if (message === undefined || message.trim() === '') {
    return null;
  }
  const safe = safeMessage(message, secrets);
  if (safe === LOAD_ERROR) {
    return null;
  }
  return safe;
}

function safeMessage(
  message: string | undefined,
  secrets: readonly string[],
): string {
  if (message === undefined || message.trim() === '') {
    return LOAD_ERROR;
  }
  const trimmed = message.trim();
  if (trimmed.length > 200) {
    return LOAD_ERROR;
  }
  const lower = trimmed.toLowerCase();
  for (const secret of secrets) {
    if (secret.trim() !== '' && lower.includes(secret.trim().toLowerCase())) {
      return LOAD_ERROR;
    }
  }
  if (/(postgres(?:ql)?|redis):\/\//i.test(trimmed)) {
    return LOAD_ERROR;
  }
  if (/bearer\s+\S+/i.test(trimmed)) {
    return LOAD_ERROR;
  }
  return trimmed;
}

function errorText(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return 'Unknown widget provider error.';
}
