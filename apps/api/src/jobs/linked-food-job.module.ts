import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { LinkedFoodController } from '../catalog/linked-food.controller.js';
import { NutritionImportAuthModule } from '../nutrition/nutrition-import-auth.module.js';
import { LinkedFoodProcessor } from './linked-food.processor.js';
import { LinkedFoodQueueService } from './linked-food-queue.service.js';

@Module({
  imports: [CatalogModule, NutritionImportAuthModule],
  controllers: [LinkedFoodController],
  providers: [LinkedFoodProcessor, LinkedFoodQueueService],
  exports: [LinkedFoodQueueService],
})
export class LinkedFoodJobModule {}
