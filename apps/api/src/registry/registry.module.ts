import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { SampleController } from '../modules/sample/sample.controller.js';
import { AdminGuard } from './admin.guard.js';
import { InstanceModuleRepository } from './instance-module.repository.js';
import { INSTANCE_MODULE_STORE } from './instance-module.store.js';
import { ModuleEnabledGuard } from './module-enabled.guard.js';
import { ModuleRegistryService } from './module-registry.service.js';
import { ModulesController } from './modules.controller.js';

@Module({
  controllers: [ModulesController, SampleController],
  providers: [
    InstanceModuleRepository,
    {
      provide: INSTANCE_MODULE_STORE,
      useExisting: InstanceModuleRepository,
    },
    ModuleRegistryService,
    AdminGuard,
    {
      provide: APP_GUARD,
      useClass: ModuleEnabledGuard,
    },
  ],
  exports: [ModuleRegistryService],
})
export class RegistryModule {}
