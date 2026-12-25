import { Module, forwardRef, type OnModuleInit } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { FilesModule } from '../../files/files.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { SensitivityModule } from '../../sensitivity/sensitivity.module.js';
import { bindKitchenSurfaces } from '../kitchen-surfaces.js';
import { FoodLogModule } from '../food-log/food-log.module.js';
import { PantryModule } from '../pantry/pantry.module.js';
import { RecipeCookService } from './recipe-cook.service.js';
import { RecipeRepository } from './recipe.repository.js';
import { RecipeService } from './recipe.service.js';
import { RecipesController } from './recipes.controller.js';

/**
 * Kitchen cookbook. AppModule imports this the same way it imports other modules.
 * Core does not keep a list of module ids. RecipeService stays generic so a
 * later recipe book can call it with its own moduleId.
 * Cooking deducts pantry stock through PantryService and may write a Personal
 * Food Log row through FoodLogService.
 */
@Module({
  imports: [
    AuthorizationModule,
    CatalogModule,
    FilesModule,
    PantryModule,
    forwardRef(() => FoodLogModule),
    RegistryModule,
    SensitivityModule,
  ],
  controllers: [RecipesController],
  providers: [RecipeRepository, RecipeService, RecipeCookService],
  exports: [RecipeService],
})
export class RecipesModule implements OnModuleInit {
  constructor(private readonly recipes: RecipeService) {}

  onModuleInit(): void {
    bindKitchenSurfaces({ recipes: this.recipes });
  }
}
