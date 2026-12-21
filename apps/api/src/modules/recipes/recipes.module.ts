import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { FilesModule } from '../../files/files.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { RecipeRepository } from './recipe.repository.js';
import { RecipeService } from './recipe.service.js';
import { RecipesController } from './recipes.controller.js';

/**
 * Kitchen cookbook. AppModule imports this the same way it imports other modules.
 * Core does not keep a list of module ids. RecipeService stays generic so a
 * later recipe book can call it with its own moduleId.
 */
@Module({
  imports: [AuthorizationModule, CatalogModule, FilesModule, RegistryModule],
  controllers: [RecipesController],
  providers: [RecipeRepository, RecipeService],
  exports: [RecipeService],
})
export class RecipesModule {}
