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
import type { FoodRecord, FoodSearchPage } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import { readClientHouseholdId } from '../authorization/client-household.js';
import {
  claimFromHouseholdQuery,
  CatalogAuthorizer,
} from './catalog-authorizer.js';
import {
  parseCreateFoodBody,
  parseFoodId,
  parseUpdateFoodBody,
} from './food-body.js';
import { rethrowFood } from './food-http.js';
import { FoodService } from './food.service.js';

/**
 * Custom foods, reads, and search of the shared catalog.
 * Imported USDA_FDC, CNF, OPEN_FOOD_FACTS, and VITA foods can be read and
 * cannot be changed here.
 * `AuthGuard` requires a session. `AuthorizationService` allows a read
 * when recipes, pantry, or the food log is enabled for the household.
 */
@Controller('foods')
@UseGuards(AuthGuard)
export class FoodsController {
  constructor(
    private readonly foods: FoodService,
    private readonly access: CatalogAuthorizer,
  ) {}

  @Get()
  async search(
    @Req() request: { user?: unknown },
    @Query() query: { [key: string]: unknown },
  ): Promise<FoodSearchPage> {
    try {
      const actor = await this.access.authorize(
        request,
        'read',
        claimFromHouseholdQuery(query.householdId),
      );
      return await this.foods.search(actor, {
        q: query.q,
        source: query.source,
        limit: query.limit,
        offset: query.offset,
      });
    } catch (error: unknown) {
      rethrowFood(error);
    }
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Req() request: { user?: unknown },
    @Body() body: unknown,
  ): Promise<FoodRecord> {
    try {
      const actor = await this.access.authorize(
        request,
        'write',
        readClientHouseholdId(body),
      );
      return await this.foods.create(actor, parseCreateFoodBody(body));
    } catch (error: unknown) {
      rethrowFood(error);
    }
  }

  @Get(':id')
  async get(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<FoodRecord> {
    try {
      const actor = await this.access.authorize(
        request,
        'read',
        claimFromHouseholdQuery(householdId),
      );
      return await this.foods.get(actor.householdId, parseFoodId(id));
    } catch (error: unknown) {
      rethrowFood(error);
    }
  }

  @Patch(':id')
  async update(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<FoodRecord> {
    try {
      const actor = await this.access.authorize(
        request,
        'write',
        readClientHouseholdId(body),
      );
      return await this.foods.update(
        actor.householdId,
        parseFoodId(id),
        parseUpdateFoodBody(body),
        actor.userId,
      );
    } catch (error: unknown) {
      rethrowFood(error);
    }
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  async remove(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Query('householdId') householdId?: string | string[],
  ): Promise<FoodRecord> {
    try {
      const actor = await this.access.authorize(
        request,
        'write',
        claimFromHouseholdQuery(householdId),
      );
      return await this.foods.delete(
        actor.householdId,
        parseFoodId(id),
        actor.userId,
      );
    } catch (error: unknown) {
      rethrowFood(error);
    }
  }
}
