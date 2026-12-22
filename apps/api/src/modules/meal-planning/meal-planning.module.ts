import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { RecipesModule } from '../recipes/recipes.module.js';
import { MealPlanController } from './meal-plan.controller.js';
import { MealPlanRepository } from './meal-plan.repository.js';
import { MealPlanService } from './meal-plan.service.js';

/**
 * Household meal plan. AppModule imports this the same way it imports other
 * modules. Core does not keep a list of module ids. Linked recipes are read
 * through RecipeService.
 */
@Module({
  imports: [AuthorizationModule, RecipesModule, RegistryModule],
  controllers: [MealPlanController],
  providers: [MealPlanRepository, MealPlanService],
  exports: [MealPlanService],
})
export class MealPlanningModule {}
