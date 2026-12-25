import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { FoodLogModule } from '../modules/food-log/food-log.module.js';
import { MealPlanningModule } from '../modules/meal-planning/meal-planning.module.js';
import { PantryModule } from '../modules/pantry/pantry.module.js';
import { RecipesModule } from '../modules/recipes/recipes.module.js';
import { SampleModule } from '../modules/sample/sample.module.js';
import { ShoppingModule } from '../modules/shopping/shopping.module.js';
import { EXPORT_CATALOG } from './export-types.js';
import { MonorepoExportCatalog } from './export-catalog.js';
import { ExportService } from './export.service.js';
import { ExportsController } from './exports.controller.js';

@Module({
  imports: [
    AuthorizationModule,
    RecipesModule,
    PantryModule,
    MealPlanningModule,
    ShoppingModule,
    FoodLogModule,
    SampleModule,
  ],
  controllers: [ExportsController],
  providers: [
    MonorepoExportCatalog,
    { provide: EXPORT_CATALOG, useExisting: MonorepoExportCatalog },
    ExportService,
  ],
  exports: [ExportService],
})
export class ExportsModule {}
