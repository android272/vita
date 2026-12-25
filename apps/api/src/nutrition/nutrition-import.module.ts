import { Module } from '@nestjs/common';
import { UsdaImportJobModule } from '../jobs/usda-import-job.module.js';
import { NutritionImportController } from './nutrition-import.controller.js';
import { UsdaZipUploadInterceptor } from './usda-upload.js';

/** Admin HTTP API for starting, watching, and pruning a USDA import. */
@Module({
  imports: [UsdaImportJobModule],
  controllers: [NutritionImportController],
  providers: [UsdaZipUploadInterceptor],
})
export class NutritionImportModule {}
