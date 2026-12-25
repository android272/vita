import { Global, Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AuditNavigationService } from './audit-navigation.service.js';
import { AuditResourceRegistry } from './audit-resource-registry.js';
import { AuditController } from './audit.controller.js';
import { AuditService } from './audit.service.js';
import { CoreAuditResources } from './core-audit-resources.js';

/**
 * Mandatory Core audit. Global so every module can record events without
 * a module-id list in Core. Not an installable or disableable module.
 */
@Global()
@Module({
  imports: [AuthorizationModule, SettingsModule],
  controllers: [AuditController],
  providers: [
    AuditService,
    AuditResourceRegistry,
    AuditNavigationService,
    CoreAuditResources,
  ],
  exports: [AuditService, AuditResourceRegistry, AuditNavigationService],
})
export class AuditModule {}
