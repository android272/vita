import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { CatalogAuthorizer } from './catalog-authorizer.js';
import { FoodRepository } from './food.repository.js';
import { FoodService } from './food.service.js';
import { FoodsController } from './foods.controller.js';
import { LinkedFoodService } from './linked-food.service.js';
import { NutritionDataSourcesController } from './nutrition-data-sources.controller.js';
import { NutritionDataSourcesService } from './nutrition-data-sources.service.js';

/**
 * Core catalog. Other modules call FoodService. They do not write Food rows.
 */
@Module({
  imports: [AuthorizationModule],
  controllers: [FoodsController, NutritionDataSourcesController],
  providers: [
    FoodRepository,
    FoodService,
    CatalogAuthorizer,
    NutritionDataSourcesService,
    LinkedFoodService,
  ],
  exports: [FoodService, LinkedFoodService],
})
export class CatalogModule {}
