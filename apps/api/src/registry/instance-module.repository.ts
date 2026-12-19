import { Injectable } from '@nestjs/common';
import type { UnitSystem } from '@vita/units';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  InstanceModuleAlreadyExistsError,
  InstanceModuleNotFoundError,
} from './module-errors.js';
import type {
  InstanceModuleStore,
  StoredInstanceModule,
} from './instance-module.store.js';

const selection = {
  moduleId: true,
  enabled: true,
  unitSystem: true,
} as const;

@Injectable()
export class InstanceModuleRepository implements InstanceModuleStore {
  constructor(private readonly prisma: PrismaService) {}

  list(): Promise<StoredInstanceModule[]> {
    return this.prisma.instanceModule.findMany({
      select: selection,
      orderBy: { moduleId: 'asc' },
    });
  }

  findByModuleId(moduleId: string): Promise<StoredInstanceModule | null> {
    return this.prisma.instanceModule.findUnique({
      where: { moduleId },
      select: selection,
    });
  }

  async insert(
    moduleId: string,
    enabled: boolean,
  ): Promise<StoredInstanceModule> {
    try {
      return await this.prisma.instanceModule.create({
        data: { moduleId, enabled },
        select: selection,
      });
    } catch (error: unknown) {
      if (prismaErrorCode(error) === 'P2002') {
        throw new InstanceModuleAlreadyExistsError(moduleId);
      }
      throw error;
    }
  }

  async updateEnabled(
    moduleId: string,
    enabled: boolean,
  ): Promise<StoredInstanceModule> {
    try {
      return await this.prisma.instanceModule.update({
        where: { moduleId },
        data: { enabled },
        select: selection,
      });
    } catch (error: unknown) {
      if (prismaErrorCode(error) === 'P2025') {
        throw new InstanceModuleNotFoundError(moduleId);
      }
      throw error;
    }
  }

  async updateUnitSystem(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<StoredInstanceModule> {
    try {
      return await this.prisma.instanceModule.update({
        where: { moduleId },
        data: { unitSystem },
        select: selection,
      });
    } catch (error: unknown) {
      if (prismaErrorCode(error) === 'P2025') {
        throw new InstanceModuleNotFoundError(moduleId);
      }
      throw error;
    }
  }
}

function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidate = error as { code?: unknown; name?: unknown };
  if (candidate.name !== 'PrismaClientKnownRequestError') {
    return undefined;
  }
  return typeof candidate.code === 'string' ? candidate.code : undefined;
}
