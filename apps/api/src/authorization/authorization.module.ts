import { Module } from '@nestjs/common';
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
import {
  ClosedShoppingVisibility,
  SHOPPING_VISIBILITY,
} from './shopping-visibility.js';

/**
 * Core authorization. No global guard: existing 401, 403, and 404 behavior
 * stays on `AuthGuard`, `AdminGuard`, and `@RequireModule`.
 * Handlers call `AuthorizationService`. Issue #34 replaces
 * `ClosedShoppingVisibility` by binding `SHOPPING_VISIBILITY`.
 */
@Module({
  imports: [RegistryModule],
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
    ClosedShoppingVisibility,
    {
      provide: SHOPPING_VISIBILITY,
      useExisting: ClosedShoppingVisibility,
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
