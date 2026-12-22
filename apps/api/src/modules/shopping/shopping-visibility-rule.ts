import type { ShoppingVisibility } from '@vita/types';

export interface ShoppingVisibilitySubject {
  visibility: ShoppingVisibility;
  createdBy: string;
  visibleUserIds: readonly string[];
}

/**
 * HOUSEHOLD is every household member who already passed AuthorizationService.
 * PRIVATE is the creator. SELECTED_USERS is the creator plus the join table.
 */
export function canSeeShoppingItem(
  item: ShoppingVisibilitySubject,
  userId: string,
): boolean {
  if (item.visibility === 'HOUSEHOLD') {
    return true;
  }
  if (item.createdBy === userId) {
    return true;
  }
  if (item.visibility === 'SELECTED_USERS') {
    return item.visibleUserIds.includes(userId);
  }
  return false;
}
