import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { ResolvedSetting } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import {
  requireAuthenticatedUser,
  type AuthenticatedUser,
} from '../auth/auth-user.js';
import type { SettingActor } from './settings.service.js';
import { SettingsService } from './settings.service.js';
import { SettingAccessError } from './setting-errors.js';
import {
  clientHouseholdFromQuery,
  parseOptionalScope,
  parseSettingWrite,
  rethrowSetting,
} from './settings-http.js';

/**
 * Declared settings. Unit defaults stay on `/settings/unit-system`.
 * The user and active household come from the session.
 */
@Controller('settings/values')
@UseGuards(AuthGuard)
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get(':key')
  async read(
    @Req() request: { user?: unknown },
    @Param('key') key: string,
    @Query('householdId') householdId: unknown,
  ): Promise<ResolvedSetting> {
    try {
      return await this.settings.resolve(
        key,
        actorFrom(request),
        clientHouseholdFromQuery(householdId),
      );
    } catch (error: unknown) {
      rethrowSetting(error);
    }
  }

  @Put(':key')
  async write(
    @Req() request: { user?: unknown },
    @Param('key') key: string,
    @Query('householdId') householdId: unknown,
    @Body() body: unknown,
  ): Promise<ResolvedSetting> {
    try {
      const parsed = parseSettingWrite(body);
      const queryHousehold = clientHouseholdFromQuery(householdId);
      const clientHouseholdId = oneHouseholdClaim(
        parsed.clientHouseholdId,
        queryHousehold,
      );
      return await this.settings.set(key, parsed.value, actorFrom(request), {
        ...(parsed.scope === undefined ? {} : { scope: parsed.scope }),
        ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
      });
    } catch (error: unknown) {
      rethrowSetting(error);
    }
  }

  @Delete(':key')
  async clear(
    @Req() request: { user?: unknown },
    @Param('key') key: string,
    @Query('householdId') householdId: unknown,
    @Query('scope') scope: unknown,
  ): Promise<ResolvedSetting> {
    try {
      const parsedScope = parseOptionalScope(scope);
      const clientHouseholdId = clientHouseholdFromQuery(householdId);
      return await this.settings.clear(key, actorFrom(request), {
        ...(parsedScope === undefined ? {} : { scope: parsedScope }),
        ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
      });
    } catch (error: unknown) {
      rethrowSetting(error);
    }
  }
}

function actorFrom(request: { user?: unknown }): SettingActor {
  const user: AuthenticatedUser = requireAuthenticatedUser(request);
  return {
    userId: user.id,
    instanceRole: user.role,
    activeHouseholdId: user.activeHousehold?.id ?? null,
  };
}

function oneHouseholdClaim(
  bodyHouseholdId: string | undefined,
  queryHouseholdId: string | undefined,
): string | undefined {
  if (bodyHouseholdId === undefined) {
    return queryHouseholdId;
  }
  if (queryHouseholdId === undefined) {
    return bodyHouseholdId;
  }
  if (bodyHouseholdId !== queryHouseholdId) {
    throw new SettingAccessError(
      'The household does not match the active household.',
    );
  }
  return bodyHouseholdId;
}
