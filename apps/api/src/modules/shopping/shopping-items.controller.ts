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
import type { ShoppingItemResponse } from '@vita/types';
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { RequireModule } from '../../registry/require-module.js';
import { allowShopping } from './shopping-access.js';
import {
  clientHouseholdClaim,
  parseCheckItem,
  parseItemId,
  parseUpdateItem,
} from './shopping-body.js';
import { rethrowShopping, toItemResponse } from './shopping-http.js';
import { SHOPPING_READ, SHOPPING_WRITE } from './shopping.js';
import { ShoppingService } from './shopping.service.js';

@Controller('shopping/items')
@RequireModule('shopping')
@UseGuards(AuthGuard)
export class ShoppingItemsController {
  constructor(
    private readonly shopping: ShoppingService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get(':id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<ShoppingItemResponse> {
    try {
      const itemId = parseItemId(id);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_READ,
        clientHouseholdClaim(householdId),
        itemId,
      );
      return toItemResponse(
        await this.shopping.getItem(actor.householdId, itemId, actor.userId),
      );
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Patch(':id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShoppingItemResponse> {
    try {
      const itemId = parseItemId(id);
      const parsed = parseUpdateItem(body);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        parsed.clientHouseholdId,
        itemId,
      );
      return toItemResponse(
        await this.shopping.updateItem(
          actor.householdId,
          itemId,
          actor.userId,
          parsed.update,
        ),
      );
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Post(':id/check')
  @HttpCode(HttpStatus.OK)
  async check(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
    @Query('householdId') householdId?: string | string[],
  ): Promise<ShoppingItemResponse> {
    try {
      const itemId = parseItemId(id);
      const parsed = parseCheckItem(body);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        parsed.clientHouseholdId ?? clientHouseholdClaim(householdId),
        itemId,
      );
      return toItemResponse(
        await this.shopping.checkItem(
          actor.householdId,
          itemId,
          actor.userId,
          parsed.check,
        ),
      );
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Post(':id/uncheck')
  @HttpCode(HttpStatus.OK)
  async uncheck(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<ShoppingItemResponse> {
    try {
      const itemId = parseItemId(id);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        clientHouseholdClaim(householdId),
        itemId,
      );
      return toItemResponse(
        await this.shopping.uncheckItem(
          actor.householdId,
          itemId,
          actor.userId,
        ),
      );
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<void> {
    try {
      const itemId = parseItemId(id);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        clientHouseholdClaim(householdId),
        itemId,
      );
      await this.shopping.deleteItem(actor.householdId, itemId, actor.userId);
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }
}
