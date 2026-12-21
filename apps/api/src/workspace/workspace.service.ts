import { Inject, Injectable } from '@nestjs/common';
import type { WorkspaceStateDocument } from '@vita/contracts';
import type { WorkspaceResponse, WorkspaceStateBody } from '@vita/types';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import { ModuleNotRegisteredError } from '../registry/module-errors.js';
import { parseModuleId } from '../registry/module-manifest.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import {
  WORKSPACE_RECORD_GATE,
  WorkspaceAccessError,
  type WorkspaceRecordGate,
} from './workspace-access.js';
import {
  emptyWorkspaceState,
  parseStoredWorkspace,
  parseWorkspaceWrite,
  WorkspaceDocumentError,
} from './workspace-document.js';
import { WorkspaceRepository } from './workspace.repository.js';

/**
 * Reads and writes the signed-in user's default workspace.
 * The user id comes from the session. Invalid or unauthorized JSON is
 * discarded on read and is not returned.
 */
@Injectable()
export class WorkspaceService {
  constructor(
    private readonly repository: WorkspaceRepository,
    private readonly authorization: AuthorizationService,
    private readonly modules: ModuleRegistryService,
    @Inject(WORKSPACE_RECORD_GATE)
    private readonly records: WorkspaceRecordGate,
  ) {}

  async read(
    principal: AuthorizationPrincipal,
    moduleId: string,
    clientHouseholdId?: string,
  ): Promise<WorkspaceResponse> {
    const id = parseModuleId(moduleId);
    const decision = await this.authorization.authorizeCommand(principal, {
      moduleId: id,
      permission: await this.permissionFor(id),
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
    if (!decision.allowed) {
      if (
        decision.reason === 'unauthenticated' ||
        decision.reason === 'household-mismatch' ||
        decision.reason === 'module-not-registered'
      ) {
        throw new AuthorizationDeniedError(decision);
      }
      return { status: 'landing', reason: 'unauthorized' };
    }
    const row = await this.repository.find(requireUserId(principal), id);
    if (row === null) {
      return { status: 'restored', state: toBody(emptyWorkspaceState()) };
    }
    const parsed = parseStoredWorkspace(row.schemaVersion, row.state);
    if (!parsed.ok) {
      return { status: 'landing', reason: parsed.reason };
    }
    const record = await this.recordVerdict(principal, id, parsed.state);
    if (record !== null) {
      return { status: 'landing', reason: record };
    }
    return { status: 'restored', state: toBody(parsed.state) };
  }

  async write(
    principal: AuthorizationPrincipal,
    moduleId: string,
    body: unknown,
    clientHouseholdId?: string,
  ): Promise<WorkspaceResponse> {
    const id = parseModuleId(moduleId);
    const state = parseWorkspaceWrite(body);
    const decision = await this.authorization.authorizeCommand(principal, {
      moduleId: id,
      permission: await this.permissionFor(id),
      ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
    });
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
    const record = await this.recordVerdict(principal, id, state);
    if (record === 'unauthorized') {
      throw new WorkspaceAccessError(
        'The selected record cannot be stored in this workspace.',
      );
    }
    if (record === 'missing-record') {
      throw new WorkspaceDocumentError('The selected record is not available.');
    }
    await this.repository.upsert(requireUserId(principal), id, state);
    return { status: 'restored', state: toBody(state) };
  }

  /**
   * Workspace is module UI state. Authorize with a permission that module
   * declares, preferring `read`, so enablement and membership still run
   * through AuthorizationService.
   */
  private async permissionFor(moduleId: string): Promise<string> {
    try {
      const summary = await this.modules.get(moduleId);
      const read = summary.permissions.find((entry) => entry.endsWith(':read'));
      const first = read ?? summary.permissions[0];
      if (first !== undefined) {
        return first;
      }
    } catch (error: unknown) {
      if (!(error instanceof ModuleNotRegisteredError)) {
        throw error;
      }
    }
    return `${moduleId}:read`;
  }

  private async recordVerdict(
    principal: AuthorizationPrincipal,
    moduleId: string,
    state: WorkspaceStateDocument,
  ): Promise<'unauthorized' | 'missing-record' | null> {
    if (state.selectedRecordId === null) {
      return null;
    }
    const verdict = await this.records.inspect({
      principal,
      moduleId,
      recordId: state.selectedRecordId,
    });
    if (verdict === 'allow') {
      return null;
    }
    if (verdict === 'missing') {
      return 'missing-record';
    }
    return 'unauthorized';
  }
}

function toBody(state: WorkspaceStateDocument): WorkspaceStateBody {
  return {
    schemaVersion: state.schemaVersion,
    destination: state.destination,
    selectedRecordId: state.selectedRecordId,
    tabs: [...state.tabs],
    filters: { ...state.filters },
    sort: state.sort,
    scroll: state.scroll,
  };
}

function requireUserId(principal: AuthorizationPrincipal): string {
  if (principal.userId === null || principal.userId.trim() === '') {
    throw new Error('Workspace state requires a signed-in user.');
  }
  return principal.userId;
}
