import { AuthorizationService } from '../../authorization/authorization.service.js';
import { FOOD_LOG_MODULE_ID } from './food-log.js';

export async function allowFoodLog(
  authorization: AuthorizationService,
  request: { user?: unknown },
  permission: 'food_log:read' | 'food_log:write',
  clientHouseholdId?: string,
): Promise<{ householdId: string; userId: string }> {
  const allowance = await authorization.authorizeHandler(request, {
    moduleId: FOOD_LOG_MODULE_ID,
    permission,
    ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
  });
  const householdId = allowance.request.householdId;
  if (householdId === null || householdId.trim() === '') {
    throw new Error('Food log requires an active household.');
  }
  return { householdId, userId: allowance.request.userId };
}
