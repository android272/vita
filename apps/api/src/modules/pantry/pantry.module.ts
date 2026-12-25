import { Module, type OnModuleInit } from '@nestjs/common';
import { AuthorizationModule } from '../../authorization/authorization.module.js';
import { CatalogModule } from '../../catalog/catalog.module.js';
import { RegistryModule } from '../../registry/registry.module.js';
import { SensitivityModule } from '../../sensitivity/sensitivity.module.js';
import { bindKitchenSurfaces } from '../kitchen-surfaces.js';
import { PantryItemsController } from './pantry-items.controller.js';
import { PantryLocationsController } from './pantry-locations.controller.js';
import { bindPantryRestock } from './pantry.events.js';
import { PantryRepository } from './pantry.repository.js';
import { PantryService } from './pantry.service.js';

/**
 * Household inventory. AppModule imports this the same way it imports other
 * modules. Core does not keep a list of module ids.
 */
@Module({
  imports: [
    AuthorizationModule,
    CatalogModule,
    RegistryModule,
    SensitivityModule,
  ],
  controllers: [PantryLocationsController, PantryItemsController],
  providers: [PantryRepository, PantryService],
  exports: [PantryService],
})
export class PantryModule implements OnModuleInit {
  constructor(private readonly pantry: PantryService) {}

  onModuleInit(): void {
    bindPantryRestock(this.pantry);
    bindKitchenSurfaces({ pantry: this.pantry });
  }
}
