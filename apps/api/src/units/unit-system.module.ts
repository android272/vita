import { Module } from '@nestjs/common';
import { InstanceSettingRepository } from '../repository/instance-setting.repository.js';
import { RegistryModule } from '../registry/registry.module.js';
import { ModuleRegistryService } from '../registry/module-registry.service.js';
import { UnitSystemController } from './unit-system.controller.js';
import { UnitSystemService } from './unit-system.service.js';

@Module({
  imports: [RegistryModule],
  controllers: [UnitSystemController],
  providers: [
    {
      provide: UnitSystemService,
      useFactory: (
        settings: InstanceSettingRepository,
        registry: ModuleRegistryService,
      ): UnitSystemService => new UnitSystemService(settings, registry),
      inject: [InstanceSettingRepository, ModuleRegistryService],
    },
  ],
  exports: [UnitSystemService],
})
export class UnitSystemModule {}
