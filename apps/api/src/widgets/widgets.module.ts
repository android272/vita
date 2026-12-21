import { Module } from '@nestjs/common';
import { AuthorizationModule } from '../authorization/authorization.module.js';
import { WidgetRegistry } from './widget-registry.service.js';
import { WidgetService } from './widget-service.js';
import { WidgetsController } from './widgets.controller.js';
import { MonorepoWidgetCatalog, WIDGET_CATALOG } from './widget-catalog.js';

@Module({
  imports: [AuthorizationModule],
  controllers: [WidgetsController],
  providers: [
    MonorepoWidgetCatalog,
    {
      provide: WIDGET_CATALOG,
      useExisting: MonorepoWidgetCatalog,
    },
    WidgetRegistry,
    WidgetService,
  ],
})
export class WidgetsModule {}
