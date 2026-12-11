import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import type { ApiHealthReport } from '@vita/types';
import { HealthService } from './health.service.js';

@Controller()
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get('health')
  async getHealth(): Promise<ApiHealthReport> {
    const report = await this.healthService.getReport();
    if (report.status === 'error') {
      throw new ServiceUnavailableException(report);
    }
    return report;
  }
}
