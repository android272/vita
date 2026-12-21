import { Injectable, Module } from '@nestjs/common';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { sampleWorkspaceChecker } from '../modules/sample/sample-workspace.js';
import type { WorkspaceRecordChecker } from '../modules/sample/sample-workspace.js';
import { RegistryModule } from '../registry/registry.module.js';
import {
  WORKSPACE_RECORD_GATE,
  type WorkspaceRecordGate,
  type WorkspaceRecordVerdict,
} from './workspace-access.js';
import { WorkspaceController } from './workspace.controller.js';
import { WorkspaceRepository } from './workspace.repository.js';
import { WorkspaceService } from './workspace.service.js';

/**
 * Checkers exported by modules. A module id that is not in this list is allowed
 * through, which is the previous default. The gate itself does not name a module.
 */
export const WORKSPACE_RECORD_CHECKERS: readonly WorkspaceRecordChecker[] = [
  sampleWorkspaceChecker,
];

@Injectable()
export class RegisteredWorkspaceRecords implements WorkspaceRecordGate {
  inspect(input: {
    principal: AuthorizationPrincipal;
    moduleId: string;
    recordId: string;
  }): Promise<WorkspaceRecordVerdict> {
    const checker = WORKSPACE_RECORD_CHECKERS.find(
      (entry) => entry.moduleId === input.moduleId,
    );
    if (checker === undefined) {
      return Promise.resolve('allow');
    }
    return checker.inspect(input);
  }
}

@Module({
  imports: [AuthorizationModule, RegistryModule],
  controllers: [WorkspaceController],
  providers: [
    WorkspaceRepository,
    RegisteredWorkspaceRecords,
    {
      provide: WORKSPACE_RECORD_GATE,
      useExisting: RegisteredWorkspaceRecords,
    },
    WorkspaceService,
  ],
})
export class WorkspaceModule {}
