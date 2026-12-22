import { Module } from '@nestjs/common';
import { ShoppingItemVisibilityService } from './shopping-item-visibility.service.js';
import { ShoppingRepository } from './shopping.repository.js';

/**
 * Prisma-only shopping visibility. AuthorizationModule binds this to
 * SHOPPING_VISIBILITY. This module does not import AuthorizationModule.
 */
@Module({
  providers: [ShoppingRepository, ShoppingItemVisibilityService],
  exports: [ShoppingRepository, ShoppingItemVisibilityService],
})
export class ShoppingVisibilityModule {}
