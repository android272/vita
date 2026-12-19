import { Injectable } from '@nestjs/common';
import { Prisma, type InstanceSetting } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  requireSettingKey,
  requireSettingValue,
} from './instance-setting-input.js';
import { prismaErrorCode } from './prisma-error.js';

export class InstanceSettingNotFoundError extends Error {
  readonly key: string;

  constructor(key: string) {
    super(`Instance setting ${key} was not found.`);
    this.name = 'InstanceSettingNotFoundError';
    this.key = key;
  }
}

/** Key/value instance configuration. Keys are case-sensitive. */
@Injectable()
export class InstanceSettingRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByKey(key: string): Promise<InstanceSetting | null> {
    const settingKey = requireSettingKey(key);
    return this.prisma.instanceSetting.findUnique({
      where: { key: settingKey },
    });
  }

  list(): Promise<InstanceSetting[]> {
    return this.prisma.instanceSetting.findMany({
      orderBy: { key: 'asc' },
    });
  }

  async set(
    key: string,
    value: Prisma.InputJsonValue | null,
  ): Promise<InstanceSetting> {
    const settingKey = requireSettingKey(key);
    const settingValue = requireSettingValue(value);
    return this.prisma.instanceSetting.upsert({
      where: { key: settingKey },
      create: { key: settingKey, value: settingValue },
      update: { value: settingValue },
    });
  }

  async setMany(
    entries: readonly { key: string; value: string }[],
  ): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    await this.prisma.$transaction(
      entries.map((entry) => {
        const settingKey = requireSettingKey(entry.key);
        const settingValue = requireSettingValue(entry.value);
        return this.prisma.instanceSetting.upsert({
          where: { key: settingKey },
          create: { key: settingKey, value: settingValue },
          update: { value: settingValue },
        });
      }),
    );
  }

  async remove(key: string): Promise<void> {
    const settingKey = requireSettingKey(key);
    try {
      await this.prisma.instanceSetting.delete({ where: { key: settingKey } });
    } catch (error: unknown) {
      if (prismaErrorCode(error) === 'P2025') {
        throw new InstanceSettingNotFoundError(settingKey);
      }
      throw error;
    }
  }
}
