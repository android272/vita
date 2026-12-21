import { Module } from '@nestjs/common';
import { NutritionIngestionService } from './nutrition-ingestion.service.js';

/**
 * Core nutrition ingestion. Staging and translation live here.
 * There is no HTTP route and no background job in this module.
 */
@Module({
  providers: [NutritionIngestionService],
  exports: [NutritionIngestionService],
})
export class NutritionModule {}
