import { Module, type OnModuleInit } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { EventsModule } from '../../events/events.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { SettingsModule } from '../../settings/settings.module.js';
import { SensitivityModule } from '../../sensitivity/sensitivity.module.js';
import { bindKitchenSurfaces } from '../kitchen-surfaces.js';
import { ShoppingItemsController } from './shopping-items.controller.js';
import { ShoppingListsController } from './shopping-lists.controller.js';
import { ShoppingVisibilityModule } from './shopping-visibility.module.js';
import { ShoppingService } from './shopping.service.js';

/**
 * Household shopping lists. AppModule imports this the same way it imports
 * other modules. Core does not keep a list of module ids. Other modules add
 * items through ShoppingService.
 */
@Module({
  imports: [
    AuthorizationModule,
    CatalogModule,
    RegistryModule,
    ShoppingVisibilityModule,
    EventsModule,
    SettingsModule,
    SensitivityModule,
  ],
  controllers: [ShoppingListsController, ShoppingItemsController],
  providers: [ShoppingService],
  exports: [ShoppingService],
})
export class ShoppingModule implements OnModuleInit {
  constructor(private readonly shopping: ShoppingService) {}

  onModuleInit(): void {
    bindKitchenSurfaces({ shopping: this.shopping });
  }
}
