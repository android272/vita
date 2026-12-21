import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { WorkspaceStateDocument } from '@vita/contracts';
import {
  DEFAULT_WORKSPACE_KEY,
  WORKSPACE_SCHEMA_VERSION,
} from './workspace-document.js';

export interface WorkspaceRow {
  userId: string;
  moduleId: string;
  workspaceKey: string;
  schemaVersion: number;
  state: unknown;
  updatedAt: Date;
}

/** Stores the Phase 1 `default` workspace for one user and module. */
@Injectable()
export class WorkspaceRepository {
  constructor(private readonly prisma: PrismaService) {}

  async find(userId: string, moduleId: string): Promise<WorkspaceRow | null> {
    const row = await this.prisma.workspaceState.findUnique({
      where: {
        userId_moduleId_workspaceKey: {
          userId,
          moduleId,
          workspaceKey: DEFAULT_WORKSPACE_KEY,
        },
      },
    });
    if (row === null) {
      return null;
    }
    return {
      userId: row.userId,
      moduleId: row.moduleId,
      workspaceKey: row.workspaceKey,
      schemaVersion: row.schemaVersion,
      state: row.state,
      updatedAt: row.updatedAt,
    };
  }

  async upsert(
    userId: string,
    moduleId: string,
    state: WorkspaceStateDocument,
  ): Promise<WorkspaceRow> {
    const json = toJson(state);
    const row = await this.prisma.workspaceState.upsert({
      where: {
        userId_moduleId_workspaceKey: {
          userId,
          moduleId,
          workspaceKey: DEFAULT_WORKSPACE_KEY,
        },
      },
      create: {
        userId,
        moduleId,
        workspaceKey: DEFAULT_WORKSPACE_KEY,
        schemaVersion: WORKSPACE_SCHEMA_VERSION,
        state: json,
      },
      update: {
        schemaVersion: WORKSPACE_SCHEMA_VERSION,
        state: json,
      },
    });
    return {
      userId: row.userId,
      moduleId: row.moduleId,
      workspaceKey: row.workspaceKey,
      schemaVersion: row.schemaVersion,
      state: row.state,
      updatedAt: row.updatedAt,
    };
  }
}

function toJson(state: WorkspaceStateDocument): Prisma.InputJsonValue {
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
