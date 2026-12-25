import type { ShoppingVisibility } from '@vita/types';

export interface ShoppingVisibilitySubject {
  visibility: ShoppingVisibility;
  createdBy: string;
  privacyControllerUserId?: string | null;
  visibleUserIds: readonly string[];
}

/**
 * HOUSEHOLD is every household member who already passed AuthorizationService.
 * PRIVATE is the privacy controller, initially the creator.
 * SELECTED_USERS is the controller plus the join table.
 */
export function shoppingPrivacyController(
  item: ShoppingVisibilitySubject,
): string {
  const controller = item.privacyControllerUserId?.trim() ?? '';
  return controller === '' ? item.createdBy : controller;
}

export function canSeeShoppingItem(
  item: ShoppingVisibilitySubject,
  userId: string,
): boolean {
  if (item.visibility === 'HOUSEHOLD') {
    return true;
  }
  if (shoppingPrivacyController(item) === userId) {
    return true;
  }
  if (item.visibility === 'SELECTED_USERS') {
    return item.visibleUserIds.includes(userId);
  }
  return false;
}
