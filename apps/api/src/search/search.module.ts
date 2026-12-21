import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { MonorepoSearchCatalog, SEARCH_CATALOG } from './search-catalog.js';
import { SearchRegistry } from './search-registry.service.js';
import { SearchService } from './search-service.js';
import { SearchController } from './search.controller.js';

@Module({
  imports: [AuthorizationModule],
  controllers: [SearchController],
  providers: [
    MonorepoSearchCatalog,
    {
      provide: SEARCH_CATALOG,
      useExisting: MonorepoSearchCatalog,
    },
    SearchRegistry,
    SearchService,
  ],
})
export class SearchModule {}
