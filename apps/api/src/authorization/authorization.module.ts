import { Module } from '@nestjs/common';
import { ShoppingItemVisibilityService } from '../modules/shopping/shopping-item-visibility.service.js';
import { ShoppingVisibilityModule } from '../modules/shopping/shopping-visibility.module.js';
import { RegistryModule } from '../registry/registry.module.js';
import { AccessGrantService } from './access-grant.service.js';
import { AuthorizationController } from './authorization.controller.js';
import { AuthorizationService } from './authorization.service.js';
import { CoreV2AuthorizationPolicy } from './core-v2-policy.js';
import { AUTHORIZATION_GRANT_STORE } from './grant-store.js';
import {
  HOUSEHOLD_ACCESS,
  HouseholdMembershipAccess,
} from './household-access.js';
import { ManagementService } from './management.service.js';
import { MODULE_ACCESS, RegistryModuleAccess } from './module-access.js';
import {
  AUTHORIZATION_POLICY,
  OpenHouseholdPolicy,
} from './open-household-policy.js';
import { PrismaAuthorizationGrantStore } from './prisma-grant-store.js';
import { PrivacyControllerService } from './privacy-controller.service.js';
import { SHOPPING_VISIBILITY } from './shopping-visibility.js';

/**
 * Core authorization. No global guard: existing 401, 403, and 404 behavior
 * stays on `AuthGuard`, `AdminGuard`, and `@RequireModule`.
 * Handlers call `AuthorizationService`. `SHOPPING_VISIBILITY` is the shopping
 * module rule for HOUSEHOLD, PRIVATE, and SELECTED_USERS.
 * Core v2 policy evaluates ownership, sharing, and management from the
 * database on every request. Kitchen household records pass HOUSEHOLD
 * ownership. Food Log entries pass PERSONAL ownership of the subject.
 * This module does not import `AuthModule`. Job and worker contexts load
 * authorization without `SESSION_SECRET`. Session cookies stay on `AuthModule`.
 */
@Module({
  imports: [RegistryModule, ShoppingVisibilityModule],
  controllers: [AuthorizationController],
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
    PrismaAuthorizationGrantStore,
    {
      provide: AUTHORIZATION_GRANT_STORE,
      useExisting: PrismaAuthorizationGrantStore,
    },
    CoreV2AuthorizationPolicy,
    {
      provide: AUTHORIZATION_POLICY,
      useExisting: CoreV2AuthorizationPolicy,
    },
    AuthorizationService,
    AccessGrantService,
    ManagementService,
    PrivacyControllerService,
  ],
  exports: [
    AuthorizationService,
    SHOPPING_VISIBILITY,
    AccessGrantService,
    ManagementService,
    PrivacyControllerService,
  ],
})
export class AuthorizationModule {}
