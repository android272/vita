import { Inject, Injectable } from '@nestjs/common';
import { createApiHealthReport } from '@vita/core';
import type { ApiHealthReport } from '@vita/types';
import { databaseErrorMessage } from './database-error.js';
import { RedisConfigError } from './jobs/redis-config.js';
import { redisErrorMessage } from './jobs/redis-error.js';
import { REDIS_PING, type RedisPing } from './jobs/redis-ping.js';
import { PrismaService } from './prisma/prisma.service.js';

type DependencyCheck = { status: 'ok' } | { status: 'error'; error: string };

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_PING) private readonly pingRedis: RedisPing,
  ) {}

  async getReport(): Promise<ApiHealthReport> {
    const [database, redis] = await Promise.all([
      this.checkDatabase(),
      this.checkRedis(),
    ]);
    return createApiHealthReport({ database, redis });
  }

  private async checkDatabase(): Promise<DependencyCheck> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok' };
    } catch (error: unknown) {
      return { status: 'error', error: databaseErrorMessage(error) };
    }
  }

  private async checkRedis(): Promise<DependencyCheck> {
    try {
      await this.pingRedis();
      return { status: 'ok' };
    } catch (error: unknown) {
      if (error instanceof RedisConfigError) {
        return { status: 'error', error: error.message };
      }
      return { status: 'error', error: redisErrorMessage(error) };
    }
  }
}
