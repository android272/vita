import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  HOUSEHOLD_RECORD_VISIBILITIES,
  type HouseholdRecordVisibility,
} from '@vita/contracts';
import { AuthGuard } from '../auth/auth.guard.js';
import type { AuthenticatedUser } from '../auth/auth-user.js';
import { CurrentUser } from '../auth/current-user.js';
import { AccessGrantService } from './access-grant.service.js';
import { AuthorizationChangeError } from './authorization-errors.js';
import { ManagementService } from './management.service.js';
import { PrivacyControllerService } from './privacy-controller.service.js';

/**
 * Core sharing, management, and privacy-controller writes.
 * Call sites still authorize reads through AuthorizationService.
 */
@Controller('authorization')
@UseGuards(AuthGuard)
export class AuthorizationController {
  constructor(
    private readonly grants: AccessGrantService,
    private readonly management: ManagementService,
    private readonly privacy: PrivacyControllerService,
  ) {}

  @Post('shares')
  @HttpCode(HttpStatus.CREATED)
  async share(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ): Promise<{ id: string }> {
    const parsed = parseShareBody(body);
    try {
      return await this.grants.sharePersonal({
        actorUserId: user.id,
        ownerUserId: parsed.ownerUserId,
        granteeUserId: parsed.granteeUserId,
        moduleId: parsed.moduleId,
        profileId: parsed.profileId,
        catalog: parsed.catalog,
        householdId: user.activeHousehold?.id ?? null,
        resourceType: parsed.resourceType,
        resourceId: parsed.resourceId,
        canDelegate: parsed.canDelegate,
      });
    } catch (error: unknown) {
      throw changeHttp(error);
    }
  }

  @Post('shares/:id/revoke')
  @HttpCode(HttpStatus.OK)
  async revokeShare(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ revoked: true }> {
    try {
      await this.grants.revoke(user.id, id);
      return { revoked: true };
    } catch (error: unknown) {
      throw changeHttp(error);
    }
  }

  @Post('management')
  @HttpCode(HttpStatus.CREATED)
  async grantManagement(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ): Promise<{ id: string }> {
    const parsed = parseManagementBody(body);
    try {
      return await this.management.grant({
        actorUserId: user.id,
        managerUserId: parsed.managerUserId,
        subjectUserId: parsed.subjectUserId,
        modules: parsed.modules,
        canDelegate: parsed.canDelegate,
      });
    } catch (error: unknown) {
      throw changeHttp(error);
    }
  }

  @Post('management/:id/revoke')
  @HttpCode(HttpStatus.OK)
  async revokeManagement(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
  ): Promise<{ revoked: true }> {
    try {
      await this.management.revoke(user.id, id);
      return { revoked: true };
    } catch (error: unknown) {
      throw changeHttp(error);
    }
  }

  @Post('records/visibility')
  @HttpCode(HttpStatus.OK)
  async changeVisibility(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
  ): Promise<{ updated: true }> {
    const householdId = user.activeHousehold?.id;
    if (householdId === undefined) {
      throw new ForbiddenException(
        'An active household membership is required.',
      );
    }
    const parsed = parseVisibilityBody(body);
    try {
      await this.privacy.changeVisibility({
        actorUserId: user.id,
        householdId,
        householdRole: user.householdRole === 'ADMIN' ? 'ADMIN' : 'MEMBER',
        moduleId: parsed.moduleId,
        resourceType: parsed.resourceType,
        resourceId: parsed.resourceId,
        createdById: parsed.createdById,
        visibility: parsed.visibility,
        selectedUserIds: parsed.selectedUserIds,
      });
      return { updated: true };
    } catch (error: unknown) {
      throw changeHttp(error);
    }
  }
}

function changeHttp(error: unknown): never {
  if (error instanceof AuthorizationChangeError) {
    if (error.status === 404) {
      throw new NotFoundException(error.message);
    }
    if (error.status === 400) {
      throw new BadRequestException(error.message);
    }
    throw new ForbiddenException(error.message);
  }
  throw error;
}

function parseShareBody(body: unknown): {
  ownerUserId: string;
  granteeUserId: string;
  moduleId: string;
  profileId: string;
  resourceType: string | null;
  resourceId: string | null;
  canDelegate: boolean;
  catalog: { permissions: string[]; capabilities: []; accessProfiles: [] };
} {
  const record = asRecord(body);
  return {
    ownerUserId: requiredId(record, 'ownerUserId'),
    granteeUserId: requiredId(record, 'granteeUserId'),
    moduleId: requiredId(record, 'moduleId'),
    profileId: requiredId(record, 'profileId'),
    resourceType: optionalId(record, 'resourceType'),
    resourceId: optionalId(record, 'resourceId'),
    canDelegate: record.canDelegate === true,
    catalog: {
      permissions: stringList(record.permissions),
      capabilities: [],
      accessProfiles: [],
    },
  };
}

function parseManagementBody(body: unknown): {
  managerUserId: string;
  subjectUserId: string;
  canDelegate: boolean;
  modules: {
    moduleId: string;
    profileId: string;
    canDelegate: boolean;
    catalog: { permissions: string[]; capabilities: []; accessProfiles: [] };
  }[];
} {
  const record = asRecord(body);
  const modules = Array.isArray(record.modules) ? record.modules : [];
  return {
    managerUserId: requiredId(record, 'managerUserId'),
    subjectUserId: requiredId(record, 'subjectUserId'),
    canDelegate: record.canDelegate === true,
    modules: modules.map((entry, index) => {
      const item = asRecord(entry, `modules[${index}]`);
      return {
        moduleId: requiredId(item, 'moduleId'),
        profileId: requiredId(item, 'profileId'),
        canDelegate: item.canDelegate === true,
        catalog: {
          permissions: stringList(item.permissions),
          capabilities: [],
          accessProfiles: [],
        },
      };
    }),
  };
}

function parseVisibilityBody(body: unknown): {
  moduleId: string;
  resourceType: string;
  resourceId: string;
  createdById: string;
  visibility: HouseholdRecordVisibility;
  selectedUserIds: string[];
} {
  const record = asRecord(body);
  const visibility = record.visibility;
  if (
    typeof visibility !== 'string' ||
    !(HOUSEHOLD_RECORD_VISIBILITIES as readonly string[]).includes(visibility)
  ) {
    throw new BadRequestException('visibility is required.');
  }
  return {
    moduleId: requiredId(record, 'moduleId'),
    resourceType: requiredId(record, 'resourceType'),
    resourceId: requiredId(record, 'resourceId'),
    createdById: requiredId(record, 'createdById'),
    visibility: visibility as HouseholdRecordVisibility,
    selectedUserIds: Array.isArray(record.selectedUserIds)
      ? record.selectedUserIds.filter(
          (value): value is string => typeof value === 'string',
        )
      : [],
  };
}

function asRecord(value: unknown, path = 'body'): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new BadRequestException(`${path} must be an object.`);
  }
  return value as Record<string, unknown>;
}

function requiredId(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${key} is required.`);
  }
  return value.trim();
}

function optionalId(
  record: Record<string, unknown>,
  key: string,
): string | null {
  const value = record[key];
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BadRequestException(`${key} must be a string.`);
  }
  return value.trim();
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((entry): entry is string => typeof entry === 'string');
}
