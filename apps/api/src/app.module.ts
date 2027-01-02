import { Module } from '@nestjs/common';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AuthorizationModule } from './authorization/authorization.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CommandsModule } from './commands/commands.module.js';
import { EventsModule } from './events/events.module.js';
import { FilesModule } from './files/files.module.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { JobsModule } from './jobs/jobs.module.js';
import { LinkedFoodJobModule } from './jobs/linked-food-job.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { NutritionImportModule } from './nutrition/nutrition-import.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { ReferenceDataModule } from './reference-data/reference-data.module.js';
import { FoodLogModule } from './modules/food-log/food-log.module.js';
import { MealPlanningModule } from './modules/meal-planning/meal-planning.module.js';
import { PantryModule } from './modules/pantry/pantry.module.js';
import { RecipesModule } from './modules/recipes/recipes.module.js';
import { ShoppingModule } from './modules/shopping/shopping.module.js';
import { SampleModule } from './modules/sample/sample.module.js';
import { RegistryModule } from './registry/registry.module.js';
import { SearchModule } from './search/search.module.js';
import { SensitivityModule } from './sensitivity/sensitivity.module.js';
import { ExportsModule } from './exports/exports.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { SetupModule } from './setup/setup.module.js';
import { UnitSystemModule } from './units/unit-system.module.js';
import { UsersModule } from './users/users.module.js';
import { WidgetsModule } from './widgets/widgets.module.js';
import { WorkspaceModule } from './workspace/workspace.module.js';

@Module({
  imports: [
    PrismaModule,
    JobsModule,
    LinkedFoodJobModule,
    NutritionImportModule,
    RegistryModule,
    FoodLogModule,
    MealPlanningModule,
    PantryModule,
    RecipesModule,
    SampleModule,
    ShoppingModule,
    AuthModule,
    AuthorizationModule,
    AuditModule,
    CatalogModule,
    ReferenceDataModule,
    CommandsModule,
    EventsModule,
    FilesModule,
    SetupModule,
    UsersModule,
    UnitSystemModule,
    SearchModule,
    SensitivityModule,
    NotificationsModule,
    ExportsModule,
    SettingsModule,
    WidgetsModule,
    WorkspaceModule,
  ],
  controllers: [AppController, HealthController],
  providers: [AppService, HealthService],
})
export class AppModule {}
