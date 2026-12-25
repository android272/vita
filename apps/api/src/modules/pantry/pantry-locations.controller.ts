import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type {
  PantryLocationListResponse,
  PantryLocationResponse,
} from '@vita/types';
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { RequireModule } from '../../registry/require-module.js';
import { allowPantry } from './pantry-access.js';
import {
  parseCreateLocation,
  parseLocationDelete,
  parseLocationId,
  parseUpdateLocation,
} from './pantry-body.js';
import {
  rethrowPantry,
  toLocationResponse,
  toLocationTree,
} from './pantry-http.js';
import { PantryService } from './pantry.service.js';

@Controller('pantry/locations')
@RequireModule('pantry')
@UseGuards(AuthGuard)
export class PantryLocationsController {
  constructor(
    private readonly pantry: PantryService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<PantryLocationListResponse> {
    try {
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:read',
        householdClaim(query.householdId),
      );
      const listed = await this.pantry.listLocations(actor.householdId);
      return {
        locations: listed.locations.map(toLocationResponse),
        tree: toLocationTree(listed.tree),
      };
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<PantryLocationResponse> {
    try {
      const parsed = parseCreateLocation(body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      const location = await this.pantry.createLocation(
        actor.householdId,
        parsed.draft,
        actor.userId,
      );
      return toLocationResponse(location);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Get(':id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<PantryLocationResponse> {
    try {
      const locationId = parseLocationId(id);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:read',
        householdClaim(householdId),
      );
      const location = await this.pantry.getLocation(
        actor.householdId,
        locationId,
      );
      return toLocationResponse(location);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Patch(':id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<PantryLocationResponse> {
    try {
      const locationId = parseLocationId(id);
      const parsed = parseUpdateLocation(body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      const location = await this.pantry.updateLocation(
        actor.householdId,
        locationId,
        parsed.update,
        actor.userId,
      );
      return toLocationResponse(location);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query() query: { [key: string]: unknown },
    @Body() body: unknown,
  ): Promise<void> {
    try {
      const locationId = parseLocationId(id);
      const parsed = parseLocationDelete(query, body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      await this.pantry.deleteLocation(
        actor.householdId,
        locationId,
        parsed.moveToLocationId,
        actor.userId,
      );
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }
}

function householdClaim(
  value: string | string[] | undefined | unknown,
): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (Array.isArray(value)) {
    const first = value[0];
    return typeof first === 'string' ? first : undefined;
  }
  return typeof value === 'string' ? value : undefined;
}
