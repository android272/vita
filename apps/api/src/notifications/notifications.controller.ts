import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { requireAuthenticatedUser } from '../auth/auth-user.js';
import type { NotificationListResponse } from './notification-types.js';
import { NotificationService } from './notification.service.js';

/**
 * In-app notifications for the signed-in user.
 * Listing is delivery: each row is re-authorized against current access.
 */
@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
  ): Promise<NotificationListResponse> {
    const user = requireAuthenticatedUser(request);
    const householdId = user.activeHousehold?.id;
    if (householdId === undefined || householdId.trim() === '') {
      return { notifications: [] };
    }
    return this.notifications.listForRecipient(user.id, householdId);
  }
}
