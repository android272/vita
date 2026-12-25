import { Module, forwardRef, type OnModuleInit } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { FilesModule } from '../../files/files.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { SensitivityModule } from '../../sensitivity/sensitivity.module.js';
import { bindKitchenSurfaces } from '../kitchen-surfaces.js';
import { RecipesModule } from '../recipes/recipes.module.js';
import { FoodLogController } from './food-log.controller.js';
import { FoodLogRepository } from './food-log.repository.js';
import { FoodLogService } from './food-log.service.js';

/**
 * Household food log. AppModule imports this the same way it imports other
 * modules. Core does not keep a list of module ids. Recipes, foods, and
 * photos are read through their owning services.
 */
@Module({
  imports: [
    AuthorizationModule,
    CatalogModule,
    FilesModule,
    forwardRef(() => RecipesModule),
    RegistryModule,
    SensitivityModule,
  ],
  controllers: [FoodLogController],
  providers: [FoodLogRepository, FoodLogService],
  exports: [FoodLogService],
})
export class FoodLogModule implements OnModuleInit {
  constructor(private readonly foodLog: FoodLogService) {}

  onModuleInit(): void {
    bindKitchenSurfaces({ foodLog: this.foodLog });
  }
}
