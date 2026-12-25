import { Module } from '@nestjs/common';
import { RegistryModule } from '../registry/registry.module.js';
import { SensitivityService } from './sensitivity.service.js';

@Module({
  imports: [RegistryModule],
  providers: [SensitivityService],
  exports: [SensitivityService],
})
export class SensitivityModule {}
