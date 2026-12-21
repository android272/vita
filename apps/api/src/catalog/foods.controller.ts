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
} from '@nestjs/common';
import type { FoodRecord } from '@vita/types';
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
 * Custom foods and reads of the shared catalog.
 * Imported USDA_FDC and VITA foods can be read and cannot be changed here.
 * There is no list or search route; that is issue #23.
 */
@Controller('foods')
export class FoodsController {
  constructor(
    private readonly foods: FoodService,
    private readonly access: CatalogAuthorizer,
  ) {}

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
      return await this.foods.delete(actor.householdId, parseFoodId(id));
    } catch (error: unknown) {
      rethrowFood(error);
    }
  }
}
