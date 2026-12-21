import { Injectable } from '@nestjs/common';
import type { JsonValue } from '@vita/contracts';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { requireHouseholdId } from '../repository/household-member-input.js';
import { requireSettingKey } from '../repository/instance-setting-input.js';
import { requireUserId } from '../repository/user-input.js';
import {
  InvalidStoredSettingError,
  UnitDefaultSettingError,
} from './setting-errors.js';
import { isUnitDefaultKey } from './setting-key.js';
import type {
  SettingAddress,
  SettingStore,
  StoredSettingValue,
} from './setting-store.js';

/** PostgreSQL tiers. Instance values use the existing `InstanceSetting` table. */
@Injectable()
export class PrismaSettingStore implements SettingStore {
  constructor(private readonly prisma: PrismaService) {}

  async read(address: SettingAddress): Promise<StoredSettingValue> {
    const key = requireAddressKey(address.key);
    switch (address.scope) {
      case 'instance':
        return readJson(
          await this.prisma.instanceSetting.findUnique({ where: { key } }),
          key,
          'instance',
        );
      case 'household':
        return readJson(
          await this.prisma.householdSetting.findUnique({
            where: {
              householdId_key: {
                householdId: requireHouseholdId(address.householdId),
                key,
              },
            },
          }),
          key,
          'household',
        );
      case 'module':
        return readJson(
          await this.prisma.moduleSetting.findUnique({
            where: {
              moduleId_key: {
                moduleId: requireModuleId(address.moduleId),
                key,
              },
            },
          }),
          key,
          'module',
        );
      case 'user':
        return readJson(
          await this.prisma.userSetting.findUnique({
            where: {
              userId_householdId_key: {
                userId: requireUserId(address.userId),
                householdId: requireHouseholdId(address.householdId),
                key,
              },
            },
          }),
          key,
          'user',
        );
      default: {
        const unexpected: never = address.scope;
        throw new Error(`Unknown setting scope "${String(unexpected)}".`);
      }
    }
  }

  async write(address: SettingAddress, value: JsonValue): Promise<void> {
    const key = requireAddressKey(address.key);
    const stored = toInputJson(key, value);
    switch (address.scope) {
      case 'instance':
        await this.prisma.instanceSetting.upsert({
          where: { key },
          create: { key, value: stored },
          update: { value: stored },
        });
        return;
      case 'household':
        await this.prisma.householdSetting.upsert({
          where: {
            householdId_key: {
              householdId: requireHouseholdId(address.householdId),
              key,
            },
          },
          create: {
            householdId: requireHouseholdId(address.householdId),
            key,
            value: stored,
          },
          update: { value: stored },
        });
        return;
      case 'module':
        await this.prisma.moduleSetting.upsert({
          where: {
            moduleId_key: { moduleId: requireModuleId(address.moduleId), key },
          },
          create: {
            moduleId: requireModuleId(address.moduleId),
            key,
            value: stored,
          },
          update: { value: stored },
        });
        return;
      case 'user':
        await this.prisma.userSetting.upsert({
          where: {
            userId_householdId_key: {
              userId: requireUserId(address.userId),
              householdId: requireHouseholdId(address.householdId),
              key,
            },
          },
          create: {
            userId: requireUserId(address.userId),
            householdId: requireHouseholdId(address.householdId),
            key,
            value: stored,
          },
          update: { value: stored },
        });
        return;
      default: {
        const unexpected: never = address.scope;
        throw new Error(`Unknown setting scope "${String(unexpected)}".`);
      }
    }
  }

  async clear(address: SettingAddress): Promise<void> {
    const key = requireAddressKey(address.key);
    switch (address.scope) {
      case 'instance':
        await this.prisma.instanceSetting.deleteMany({ where: { key } });
        return;
      case 'household':
        await this.prisma.householdSetting.deleteMany({
          where: { householdId: requireHouseholdId(address.householdId), key },
        });
        return;
      case 'module':
        await this.prisma.moduleSetting.deleteMany({
          where: { moduleId: requireModuleId(address.moduleId), key },
        });
        return;
      case 'user':
        await this.prisma.userSetting.deleteMany({
          where: {
            userId: requireUserId(address.userId),
            householdId: requireHouseholdId(address.householdId),
            key,
          },
        });
        return;
      default: {
        const unexpected: never = address.scope;
        throw new Error(`Unknown setting scope "${String(unexpected)}".`);
      }
    }
  }
}

function requireAddressKey(key: string): string {
  if (isUnitDefaultKey(key)) {
    throw new UnitDefaultSettingError(key);
  }
  return requireSettingKey(key);
}

function requireModuleId(moduleId: string): string {
  const trimmed = moduleId.trim();
  if (trimmed === '') {
    throw new Error('Setting module id is empty.');
  }
  return trimmed;
}

function readJson(
  row: { value: Prisma.JsonValue } | null,
  key: string,
  scope: string,
): StoredSettingValue {
  if (row === null) {
    return { present: false };
  }
  return { present: true, value: storedJson(row.value, key, scope) };
}

function storedJson(
  value: Prisma.JsonValue,
  key: string,
  scope: string,
): JsonValue {
  if (
    value === null ||
    typeof value === 'object' ||
    (typeof value === 'number' && !Number.isFinite(value))
  ) {
    throw new InvalidStoredSettingError(
      key,
      `Stored setting ${key} at ${scope} must be a boolean, string, number, or integer.`,
    );
  }
  return value;
}

function toInputJson(key: string, value: JsonValue): Prisma.InputJsonValue {
  if (value === null || typeof value === 'object') {
    throw new InvalidStoredSettingError(
      key,
      `Setting ${key} must be a boolean, string, number, or integer.`,
    );
  }
  return value;
}
