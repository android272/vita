import type { AuthorizationPrincipal } from '../../authorization/authorization.service.js';
import type { WorkspaceRecordVerdict } from '../../workspace/workspace-access.js';
import { sampleDirectory } from './sample-directory.js';

export interface WorkspaceRecordChecker {
  moduleId: string;
  inspect(input: {
    principal: AuthorizationPrincipal;
    moduleId: string;
    recordId: string;
  }): Promise<WorkspaceRecordVerdict>;
}

/**
 * Sample notes are the only records this checker knows.
 * The workspace gate calls every checker whose moduleId matches.
 * It does not special-case the id inside Core.
 */
export const sampleWorkspaceChecker: WorkspaceRecordChecker = {
  moduleId: 'sample',
  async inspect(input): Promise<WorkspaceRecordVerdict> {
    const householdId = input.principal.activeHouseholdId;
    if (householdId === null || householdId.trim() === '') {
      return 'deny';
    }
    const note = await sampleDirectory().find(householdId, input.recordId);
    if (note === null) {
      return 'missing';
    }
    return 'allow';
  },
};
