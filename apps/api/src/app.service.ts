import { Injectable } from '@nestjs/common';
import { createHealthStatus } from '@vita/core';
import type { HealthStatus } from '@vita/types';

@Injectable()
export class AppService {
  getHealth(): HealthStatus {
    return createHealthStatus();
  }
}
