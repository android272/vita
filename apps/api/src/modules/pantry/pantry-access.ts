import { AuthorizationService } from '../../authorization/authorization.service.js';

export async function allowPantry(
  authorization: AuthorizationService,
  request: { user?: unknown },
  permission: 'pantry:read' | 'pantry:write',
  clientHouseholdId?: string,
): Promise<{ householdId: string; userId: string }> {
  const allowance = await authorization.authorizeHandler(request, {
    moduleId: 'pantry',
    permission,
    ...(clientHouseholdId === undefined ? {} : { clientHouseholdId }),
  });
  const householdId = allowance.request.householdId;
  if (householdId === null || householdId.trim() === '') {
    throw new Error('Pantry requires an active household.');
  }
  return { householdId, userId: allowance.request.userId };
}
