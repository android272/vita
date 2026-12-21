import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { RegistryModule } from '../registry/registry.module.js';
import {
  AllowWorkspaceRecords,
  WORKSPACE_RECORD_GATE,
} from './workspace-access.js';
import { WorkspaceController } from './workspace.controller.js';
import { WorkspaceRepository } from './workspace.repository.js';
import { WorkspaceService } from './workspace.service.js';

@Module({
  imports: [AuthorizationModule, RegistryModule],
  controllers: [WorkspaceController],
  providers: [
    WorkspaceRepository,
    AllowWorkspaceRecords,
    {
      provide: WORKSPACE_RECORD_GATE,
      useExisting: AllowWorkspaceRecords,
    },
    WorkspaceService,
  ],
})
export class WorkspaceModule {}
