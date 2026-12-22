import { AuthorizationService } from '../../authorization/authorization.service.js';
import { SHOPPING_ITEM_RESOURCE } from '../../authorization/shopping-visibility.js';
import {
  SHOPPING_MODULE_ID,
  SHOPPING_READ,
  SHOPPING_WRITE,
} from './shopping.js';

export async function allowShopping(
  authorization: AuthorizationService,
  request: { user?: unknown },
  permission: typeof SHOPPING_READ | typeof SHOPPING_WRITE,
  clientHouseholdId?: string,
  itemId?: string,
): Promise<{ householdId: string; userId: string }> {
  const allowance = await authorization.authorizeHandler(request, {
    moduleId: SHOPPING_MODULE_ID,
    permission,
    ...(itemId === undefined
      ? {}
      : { resource: { type: SHOPPING_ITEM_RESOURCE, id: itemId } }),
    ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
  });
  const householdId = allowance.request.householdId;
  if (householdId === null || householdId.trim() === '') {
    throw new Error('Shopping requires an active household.');
  }
  return { householdId, userId: allowance.request.userId };
}
