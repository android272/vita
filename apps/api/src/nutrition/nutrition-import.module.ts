import { Module } from '@nestjs/common';
import { ReferenceImportJobModule } from '../jobs/reference-import-job.module.js';
import { NutritionImportController } from './nutrition-import.controller.js';
import { CnfZipUploadInterceptor } from './cnf/cnf-upload.js';
import { UsdaZipUploadInterceptor } from './usda-upload.js';

/** Admin HTTP API for starting, watching, and pruning a USDA or CNF import. */
@Module({
  imports: [ReferenceImportJobModule],
  controllers: [NutritionImportController],
  providers: [UsdaZipUploadInterceptor, CnfZipUploadInterceptor],
})
export class NutritionImportModule {}
