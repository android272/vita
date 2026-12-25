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
  PantryConsumeResponse,
  PantryItemListResponse,
  PantryItemResponse,
} from '@vita/types';
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { parseVisibilityChange } from '../../authorization/visibility-body.js';
import { RequireModule } from '../../registry/require-module.js';
import { allowPantry } from './pantry-access.js';
import {
  parseConsume,
  parseCreateItem,
  parseHouseholdConsume,
  parseItemId,
  parseItemQuery,
  parseUpdateItem,
} from './pantry-body.js';
import {
  rethrowPantry,
  toItemResponse,
  toRollupResponse,
} from './pantry-http.js';
import { PantryService } from './pantry.service.js';

@Controller('pantry')
@RequireModule('pantry')
@UseGuards(AuthGuard)
export class PantryItemsController {
  constructor(
    private readonly pantry: PantryService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get('items')
  async list(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<PantryItemListResponse> {
    try {
      const parsed = parseItemQuery(query);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:read',
        parsed.clientHouseholdId,
      );
      const listed = await this.pantry.listItems(
        actor.householdId,
        parsed.filter,
        new Date(),
        actor.userId,
      );
      return {
        items: listed.items.map(toItemResponse),
        rollups: listed.rollups.map(toRollupResponse),
      };
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Post('items')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<PantryItemResponse> {
    try {
      const parsed = parseCreateItem(body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      const item = await this.pantry.createItem(
        actor.householdId,
        parsed.draft,
        actor.userId,
      );
      return toItemResponse(item);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Post('consume')
  @HttpCode(HttpStatus.OK)
  async consumeHousehold(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<PantryConsumeResponse> {
    try {
      const parsed = parseHouseholdConsume(body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      const target =
        parsed.foodId !== null
          ? { foodId: parsed.foodId }
          : { name: parsed.name ?? '' };
      const result = await this.pantry.consumeHousehold(
        actor.householdId,
        target,
        parsed.request,
        actor.userId,
      );
      return {
        groupKey: result.groupKey,
        foodId: result.foodId,
        name: result.name,
        requestedQuantity: result.requestedQuantity,
        requestedUnit: result.requestedUnit,
        drawn: result.drawn,
        items: result.items.map(toItemResponse),
      };
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Get('items/:id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<PantryItemResponse> {
    try {
      const itemId = parseItemId(id);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:read',
        claim(householdId),
      );
      const item = await this.pantry.getItem(
        actor.householdId,
        itemId,
        actor.userId,
      );
      return toItemResponse(item);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Patch('items/:id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<PantryItemResponse> {
    try {
      const itemId = parseItemId(id);
      const parsed = parseUpdateItem(body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      const item = await this.pantry.updateItem(
        actor.householdId,
        itemId,
        parsed.update,
        actor.userId,
      );
      return toItemResponse(item);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Post('items/:id/visibility')
  @HttpCode(HttpStatus.OK)
  async changeVisibility(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<PantryItemResponse> {
    try {
      const itemId = parseItemId(id);
      const parsed = parseVisibilityChange(body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      const householdRole =
        typeof request.user === 'object' &&
        request.user !== null &&
        'householdRole' in request.user &&
        request.user.householdRole === 'ADMIN'
          ? 'ADMIN'
          : 'MEMBER';
      const item = await this.pantry.changeVisibility(
        actor.householdId,
        itemId,
        actor.userId,
        householdRole,
        parsed.visibility,
        parsed.selectedUserIds,
      );
      return toItemResponse(item);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Delete('items/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<void> {
    try {
      const itemId = parseItemId(id);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        claim(householdId),
      );
      await this.pantry.removeItem(actor.householdId, itemId, actor.userId);
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }

  @Post('items/:id/consume')
  @HttpCode(HttpStatus.OK)
  async consume(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<PantryConsumeResponse> {
    try {
      const itemId = parseItemId(id);
      const parsed = parseConsume(body);
      const actor = await allowPantry(
        this.authorization,
        request,
        'pantry:write',
        parsed.clientHouseholdId,
      );
      const result = await this.pantry.consumeItem(
        actor.householdId,
        itemId,
        parsed.request,
        actor.userId,
      );
      return {
        groupKey: result.groupKey,
        foodId: result.foodId,
        name: result.name,
        requestedQuantity: result.requestedQuantity,
        requestedUnit: result.requestedUnit,
        drawn: result.drawn,
        items: result.items.map(toItemResponse),
      };
    } catch (error: unknown) {
      rethrowPantry(error);
    }
  }
}

function claim(value: string | string[] | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  const householdId = Array.isArray(value) ? value[0] : value;
  return householdId;
}
