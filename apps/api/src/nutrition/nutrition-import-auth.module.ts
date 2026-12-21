import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { NutritionImportAuthorizer } from './nutrition-import.authorizer.js';

/** Admin check for the USDA import HTTP route and the import job. */
@Module({
  imports: [PrismaModule, AuthorizationModule],
  providers: [NutritionImportAuthorizer],
  exports: [NutritionImportAuthorizer],
})
export class NutritionImportAuthModule {}
