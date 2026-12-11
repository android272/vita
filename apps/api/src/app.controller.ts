import { Controller, Get } from '@nestjs/common';
import type { HealthStatus } from '@vita/types';
import { AppService } from './app.service.js';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get()
  getHealth(): HealthStatus {
    return this.appService.getHealth();
  }
}
