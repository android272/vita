import { AuthorizationService } from '../../authorization/authorization.service.js';
import { MEAL_PLANNING_MODULE_ID } from './meal-plan.js';

export async function allowMealPlan(
  authorization: AuthorizationService,
  request: { user?: unknown },
  permission: 'meal_plan:read' | 'meal_plan:write',
  clientHouseholdId?: string,
): Promise<{ householdId: string; userId: string }> {
  const allowance = await authorization.authorizeHandler(request, {
    moduleId: MEAL_PLANNING_MODULE_ID,
    permission,
    ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
  });
  const householdId = allowance.request.householdId;
  if (householdId === null || householdId.trim() === '') {
    throw new Error('Meal planning requires an active household.');
  }
  return { householdId, userId: allowance.request.userId };
}
