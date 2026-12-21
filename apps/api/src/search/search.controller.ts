import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { SearchResponse } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import { principalFromRequest } from '../authorization/authorization.service.js';
import { rethrowPlatform } from '../platform/platform-http.js';
import { SearchQueryError } from './search-errors.js';
import { SearchService } from './search-service.js';

/** Core search across module providers. Matching does not run commands. */
@Controller('search')
@UseGuards(AuthGuard)
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get()
  async query(
    @Req() request: { user?: unknown },
    @Query('q') query: unknown,
  ): Promise<SearchResponse> {
    try {
      if (Array.isArray(query)) {
        throw new SearchQueryError('Search query must be a string.');
      }
      return await this.search.search(
        principalFromRequest(request),
        typeof query === 'string' ? query : '',
      );
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }
}
