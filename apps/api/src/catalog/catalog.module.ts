import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { CatalogAuthorizer } from './catalog-authorizer.js';
import { FoodRepository } from './food.repository.js';
import { FoodService } from './food.service.js';
import { FoodsController } from './foods.controller.js';

/**
 * Core catalog. Other modules call FoodService. They do not write Food rows.
 */
@Module({
  imports: [AuthorizationModule],
  controllers: [FoodsController],
  providers: [FoodRepository, FoodService, CatalogAuthorizer],
  exports: [FoodService],
})
export class CatalogModule {}
