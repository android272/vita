import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { NutritionDataSourcesResponse } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import {
  CatalogAuthorizer,
  claimFromHouseholdQuery,
} from './catalog-authorizer.js';
import { rethrowFood } from './food-http.js';
import { NutritionDataSourcesService } from './nutrition-data-sources.service.js';

/**
 * Read-only nutrition source status for Data sources and About.
 * Any signed-in household member who can read the catalog may call this.
 * Import controls stay on the admin nutrition routes.
 */
@Controller('nutrition/sources')
@UseGuards(AuthGuard)
export class NutritionDataSourcesController {
  constructor(
    private readonly sources: NutritionDataSourcesService,
    private readonly access: CatalogAuthorizer,
  ) {}

  @Get()
  async list(
    @Req() request: { user?: unknown },
    @Query('householdId') householdId?: string | string[],
  ): Promise<NutritionDataSourcesResponse> {
    try {
      await this.access.authorize(
        request,
        'read',
        claimFromHouseholdQuery(householdId),
      );
      return await this.sources.list();
    } catch (error: unknown) {
      rethrowFood(error);
    }
  }
}
