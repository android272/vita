import { Module } from '@nestjs/common';
import { ShoppingItemVisibilityService } from '../modules/shopping/shopping-item-visibility.service.js';
import { ShoppingVisibilityModule } from '../modules/shopping/shopping-visibility.module.js';
import { RegistryModule } from '../registry/registry.module.js';
import { AuthorizationService } from './authorization.service.js';
import {
  HOUSEHOLD_ACCESS,
  HouseholdMembershipAccess,
} from './household-access.js';
import { MODULE_ACCESS, RegistryModuleAccess } from './module-access.js';
import {
  AUTHORIZATION_POLICY,
  OpenHouseholdPolicy,
} from './open-household-policy.js';
import { SHOPPING_VISIBILITY } from './shopping-visibility.js';

/**
 * Core authorization. No global guard: existing 401, 403, and 404 behavior
 * stays on `AuthGuard`, `AdminGuard`, and `@RequireModule`.
 * Handlers call `AuthorizationService`. `SHOPPING_VISIBILITY` is the shopping
 * module rule for HOUSEHOLD, PRIVATE, and SELECTED_USERS.
 */
@Module({
  imports: [RegistryModule, ShoppingVisibilityModule],
  providers: [
    RegistryModuleAccess,
    {
      provide: MODULE_ACCESS,
      useExisting: RegistryModuleAccess,
    },
    HouseholdMembershipAccess,
    {
      provide: HOUSEHOLD_ACCESS,
      useExisting: HouseholdMembershipAccess,
    },
    {
      provide: SHOPPING_VISIBILITY,
      useExisting: ShoppingItemVisibilityService,
    },
    OpenHouseholdPolicy,
    {
      provide: AUTHORIZATION_POLICY,
      useExisting: OpenHouseholdPolicy,
    },
    AuthorizationService,
  ],
  exports: [AuthorizationService, SHOPPING_VISIBILITY],
})
export class AuthorizationModule {}
