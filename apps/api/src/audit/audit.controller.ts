import { Controller, Get, Param, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { principalFromRequest } from '../authorization/authorization.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { AuthenticatedUser } from '../auth/auth-user.js';
import { isAuthenticatedUser } from '../auth/auth-user.js';
import { AuditNavigationService } from './audit-navigation.service.js';
import {
  AuditAuthError,
  AuditNotFoundError,
  parseAuditEventId,
  rethrowAudit,
} from './audit-http.js';
import { HIDE_ACCESS_HISTORY_KEY } from './audit-types.js';
import type {
  AuditHistoryResponse,
  AuditNavigationDescriptor,
} from './audit-types.js';
import { AuditService } from './audit.service.js';

/**
 * Access history for the signed-in user.
 * Interim visibility: own actions and activity on own Personal records.
 * Hiding the UI does not disable this API or logging.
 */
@Controller('audit')
@UseGuards(AuthGuard)
export class AuditController {
  constructor(
    private readonly audit: AuditService,
    private readonly navigation: AuditNavigationService,
    private readonly settings: SettingsService,
  ) {}

  @Get('history')
  async history(
    @Req() request: { user?: unknown },
  ): Promise<AuditHistoryResponse> {
    try {
      const user = requireUser(request);
      const hidden = await this.isHidden(user);
      const events = await this.audit.listForViewer(user.id);
      return { hidden, events };
    } catch (error: unknown) {
      rethrowAudit(error);
    }
  }

  @Get('events/:id/resource')
  async resource(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
  ): Promise<AuditNavigationDescriptor> {
    try {
      requireUser(request);
      const descriptor = await this.navigation.resolve(
        principalFromRequest(request),
        parseAuditEventId(id),
      );
      if (descriptor === null) {
        throw new AuditNotFoundError();
      }
      return descriptor;
    } catch (error: unknown) {
      rethrowAudit(error);
    }
  }

  private async isHidden(user: AuthenticatedUser): Promise<boolean> {
    const resolved = await this.settings.resolve(HIDE_ACCESS_HISTORY_KEY, {
      userId: user.id,
      instanceRole: user.role,
      activeHouseholdId: user.activeHousehold?.id ?? null,
    });
    return resolved.value === true;
  }
}

function requireUser(request: { user?: unknown }): AuthenticatedUser {
  if (!isAuthenticatedUser(request.user)) {
    throw new AuditAuthError();
  }
  return request.user;
}
