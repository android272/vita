import { Module } from '@nestjs/common';
import { UsdaImportJobModule } from '../jobs/usda-import-job.module.js';
import { NutritionImportController } from './nutrition-import.controller.js';
import { CnfZipUploadInterceptor } from './cnf/cnf-upload.js';
import { UsdaZipUploadInterceptor } from './usda-upload.js';

/** Admin HTTP API for starting, watching, and pruning a USDA or CNF import. */
@Module({
  imports: [UsdaImportJobModule],
  controllers: [NutritionImportController],
  providers: [UsdaZipUploadInterceptor, CnfZipUploadInterceptor],
})
export class NutritionImportModule {}
