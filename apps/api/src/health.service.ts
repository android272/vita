import { Injectable } from '@nestjs/common';
import { createApiHealthReport } from '@vita/core';
import type { ApiHealthReport } from '@vita/types';
import { databaseErrorMessage } from './database-error.js';
import { PrismaService } from './prisma/prisma.service.js';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async getReport(): Promise<ApiHealthReport> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return createApiHealthReport({ status: 'ok' });
    } catch (error: unknown) {
      return createApiHealthReport({
        status: 'error',
        error: databaseErrorMessage(error),
      });
    }
  }
}
