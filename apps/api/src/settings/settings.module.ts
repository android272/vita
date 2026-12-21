import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { RegistryModule } from '../registry/registry.module.js';
import { PrismaSettingStore } from './prisma-setting-store.js';
import { SettingCatalog } from './setting-catalog.js';
import { SETTING_STORE } from './setting-store.js';
import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';
import { UserModulePrivacyRepository } from './user-module-privacy.repository.js';

@Module({
  imports: [RegistryModule, AuthorizationModule],
  controllers: [SettingsController],
  providers: [
    PrismaSettingStore,
    { provide: SETTING_STORE, useExisting: PrismaSettingStore },
    SettingCatalog,
    SettingsService,
    UserModulePrivacyRepository,
  ],
  exports: [SettingsService, UserModulePrivacyRepository],
})
export class SettingsModule {}
