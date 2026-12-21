import { Injectable } from '@nestjs/common';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';

export type WorkspaceRecordVerdict = 'allow' | 'missing' | 'deny';

/** The caller may use the module, but this record is not theirs to store. */
export class WorkspaceAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkspaceAccessError';
  }
}

/**
 * Whether the signed-in user may keep a selected record in workspace state.
 * The default allows the id. A module can replace this binding when it owns
 * records. A denial discards the saved state on read and rejects the write.
 */
export interface WorkspaceRecordGate {
  inspect(input: {
    principal: AuthorizationPrincipal;
    moduleId: string;
    recordId: string;
  }): Promise<WorkspaceRecordVerdict>;
}

export const WORKSPACE_RECORD_GATE = Symbol('WORKSPACE_RECORD_GATE');

@Injectable()
export class AllowWorkspaceRecords implements WorkspaceRecordGate {
  inspect(): Promise<WorkspaceRecordVerdict> {
    return Promise.resolve('allow');
  }
}
