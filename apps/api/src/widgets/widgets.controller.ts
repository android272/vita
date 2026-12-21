import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { WidgetDataResponse, WidgetSummary } from '@vita/types';
import { AuthGuard } from '../auth/auth.guard.js';
import { principalFromRequest } from '../authorization/authorization.service.js';
import { rethrowPlatform } from '../platform/platform-http.js';
import { parseWidgetData } from './widget-http.js';
import { WidgetService } from './widget-service.js';

/** Widget catalog and authorized data for the shell. */
@Controller('widgets')
@UseGuards(AuthGuard)
export class WidgetsController {
  constructor(private readonly widgets: WidgetService) {}

  @Get()
  async list(@Req() request: { user?: unknown }): Promise<WidgetSummary[]> {
    try {
      return await this.widgets.list(principalFromRequest(request));
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }

  @Post(':id/data')
  async data(
    @Req() request: { user?: unknown },
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<WidgetDataResponse> {
    try {
      return await this.widgets.data(
        principalFromRequest(request),
        id,
        parseWidgetData(body),
      );
    } catch (error: unknown) {
      rethrowPlatform(error);
    }
  }
}
