import { Injectable } from '@nestjs/common';
import type { UnitSystem } from '@vita/units';
import { PrismaService } from '../prisma/prisma.service.js';
import { coherentModuleUnitSystem } from '../units/dimension-unit-system.js';
import {
  InstanceModuleAlreadyExistsError,
  InstanceModuleNotFoundError,
} from './module-errors.js';
import type {
  InstanceModuleStore,
  ModuleDimensionOverrides,
  StoredInstanceModule,
} from './instance-module.store.js';

const selection = {
  moduleId: true,
  enabled: true,
  unitSystem: true,
  volumeUnitSystem: true,
  weightUnitSystem: true,
  lengthUnitSystem: true,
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

  updateUnitSystem(
    moduleId: string,
    unitSystem: UnitSystem | null,
  ): Promise<StoredInstanceModule> {
    return this.updateDimensionUnitSystems(moduleId, {
      volumeUnitSystem: unitSystem,
      weightUnitSystem: unitSystem,
      lengthUnitSystem: unitSystem,
    });
  }

  async updateDimensionUnitSystems(
    moduleId: string,
    overrides: ModuleDimensionOverrides,
  ): Promise<StoredInstanceModule> {
    const unitSystem = coherentModuleUnitSystem({
      volume: overrides.volumeUnitSystem,
      weight: overrides.weightUnitSystem,
      length: overrides.lengthUnitSystem,
    });
    try {
      return await this.prisma.instanceModule.update({
        where: { moduleId },
        data: {
          unitSystem,
          volumeUnitSystem: overrides.volumeUnitSystem,
          weightUnitSystem: overrides.weightUnitSystem,
          lengthUnitSystem: overrides.lengthUnitSystem,
        },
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
