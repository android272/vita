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
  ShoppingClearCheckedResponse,
  ShoppingItemListResponse,
  ShoppingItemResponse,
  ShoppingListCollectionResponse,
  ShoppingListResponse,
} from '@vita/types';
import { AuthGuard } from '../../auth/auth.guard.js';
import { AuthorizationService } from '../../authorization/authorization.service.js';
import { RequireModule } from '../../registry/require-module.js';
import { allowShopping } from './shopping-access.js';
import {
  clientHouseholdClaim,
  parseCreateItem,
  parseCreateList,
  parseHouseholdQuery,
  parseItemQuery,
  parseListId,
  parseUpdateList,
} from './shopping-body.js';
import {
  rethrowShopping,
  toItemResponse,
  toListResponse,
} from './shopping-http.js';
import { SHOPPING_READ, SHOPPING_WRITE } from './shopping.js';
import { ShoppingService } from './shopping.service.js';

@Controller('shopping')
@RequireModule('shopping')
@UseGuards(AuthGuard)
export class ShoppingListsController {
  constructor(
    private readonly shopping: ShoppingService,
    private readonly authorization: AuthorizationService,
  ) {}

  @Get('lists')
  async list(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<ShoppingListCollectionResponse> {
    try {
      const parsed = parseHouseholdQuery(query);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_READ,
        parsed.clientHouseholdId,
      );
      const lists = await this.shopping.listLists(actor.householdId);
      return { lists: lists.map(toListResponse) };
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Post('lists')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<ShoppingListResponse> {
    try {
      const parsed = parseCreateList(body);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        parsed.clientHouseholdId,
      );
      const list = await this.shopping.createList(
        actor.householdId,
        parsed.draft,
        actor.userId,
      );
      return toListResponse(list);
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Get('lists/:id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<ShoppingListResponse> {
    try {
      const listId = parseListId(id);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_READ,
        clientHouseholdClaim(householdId),
      );
      return toListResponse(
        await this.shopping.getList(actor.householdId, listId),
      );
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Patch('lists/:id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShoppingListResponse> {
    try {
      const listId = parseListId(id);
      const parsed = parseUpdateList(body);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        parsed.clientHouseholdId,
      );
      return toListResponse(
        await this.shopping.updateList(
          actor.householdId,
          listId,
          parsed.update,
          actor.userId,
        ),
      );
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Delete('lists/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<void> {
    try {
      const listId = parseListId(id);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        clientHouseholdClaim(householdId),
      );
      await this.shopping.deleteList(actor.householdId, listId, actor.userId);
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Get('lists/:id/items')
  async listItems(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query() query: { [key: string]: unknown },
  ): Promise<ShoppingItemListResponse> {
    try {
      const listId = parseListId(id);
      const parsed = parseItemQuery(query);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_READ,
        parsed.clientHouseholdId,
      );
      const listed = await this.shopping.listItems(
        actor.householdId,
        listId,
        actor.userId,
        parsed.filter,
      );
      return {
        items: listed.items.map(toItemResponse),
        ...(listed.groups === undefined
          ? {}
          : {
              groups: listed.groups.map((group) => ({
                key: group.key,
                items: group.items.map(toItemResponse),
              })),
            }),
      };
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Post('lists/:id/items')
  @HttpCode(HttpStatus.CREATED)
  async addItem(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<ShoppingItemResponse> {
    try {
      const listId = parseListId(id);
      const parsed = parseCreateItem(listId, body);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        parsed.clientHouseholdId,
      );
      return toItemResponse(
        await this.shopping.addItem(
          actor.householdId,
          actor.userId,
          parsed.draft,
        ),
      );
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }

  @Post('lists/:id/clear-checked')
  @HttpCode(HttpStatus.OK)
  async clearChecked(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query() query: { [key: string]: unknown },
  ): Promise<ShoppingClearCheckedResponse> {
    try {
      const listId = parseListId(id);
      const parsed = parseHouseholdQuery(query);
      const actor = await allowShopping(
        this.authorization,
        request,
        SHOPPING_WRITE,
        parsed.clientHouseholdId,
      );
      const clearedIds = await this.shopping.clearChecked(
        actor.householdId,
        listId,
        actor.userId,
      );
      return { clearedIds };
    } catch (error: unknown) {
      rethrowShopping(error);
    }
  }
}
