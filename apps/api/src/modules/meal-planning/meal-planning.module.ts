import { Module, type OnModuleInit } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { SensitivityModule } from '../../sensitivity/sensitivity.module.js';
import { bindKitchenSurfaces } from '../kitchen-surfaces.js';
import { PantryModule } from '../pantry/pantry.module.js';
import { RecipesModule } from '../recipes/recipes.module.js';
import { ShoppingModule } from '../shopping/shopping.module.js';
import { MealPlanController } from './meal-plan.controller.js';
import { MealPlanRepository } from './meal-plan.repository.js';
import { MealPlanService } from './meal-plan.service.js';
import { MealPlanShoppingService } from './meal-plan-shopping.service.js';

/**
 * Household meal plan. AppModule imports this the same way it imports other
 * modules. Core does not keep a list of module ids. Linked recipes are read
 * through RecipeService. Shopping generation writes through ShoppingService.
 */
@Module({
  imports: [
    AuthorizationModule,
    CatalogModule,
    PantryModule,
    RecipesModule,
    RegistryModule,
    ShoppingModule,
    SensitivityModule,
  ],
  controllers: [MealPlanController],
  providers: [MealPlanRepository, MealPlanService, MealPlanShoppingService],
  exports: [MealPlanService],
})
export class MealPlanningModule implements OnModuleInit {
  constructor(private readonly mealPlan: MealPlanService) {}

  onModuleInit(): void {
    bindKitchenSurfaces({ mealPlan: this.mealPlan });
  }
}
