import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { RegistryModule } from '../registry/registry.module.js';
import { CoreNotificationResources } from './core-notification-resources.js';
import { NotificationResourceRegistry } from './notification-resource-registry.js';
import { NotificationService } from './notification.service.js';
import { NotificationsController } from './notifications.controller.js';

/**
 * Core privacy notifications. Independent of AuthModule so job workers can
 * load authorization without SESSION_SECRET. Delivery re-authorizes every
 * notification and never stores preview text.
 */
@Module({
  imports: [AuthorizationModule, RegistryModule],
  controllers: [NotificationsController],
  providers: [
    NotificationResourceRegistry,
    CoreNotificationResources,
    NotificationService,
  ],
  exports: [NotificationService, NotificationResourceRegistry],
})
export class NotificationsModule {}
