import { Injectable } from '@nestjs/common';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import { AuthorizationService } from '../authorization/authorization.service.js';
import { InvalidUserInputError } from '../repository/user-input.js';
import { UserRepository } from '../repository/user.repository.js';

/**
 * The signed-in user is not an active instance admin.
 * HTTP maps this to 403. A job fails with the same message.
 */
export class NutritionImportForbiddenError extends Error {
  constructor(message = 'Admin role is required.') {
    super(message);
    this.name = 'NutritionImportForbiddenError';
  }
}

/**
 * Instance administration for a USDA import.
 * AdminGuard is the HTTP status-code gate. This loads the user row again so a
 * queued job still fails after that person is demoted or deactivated, then
 * calls AuthorizationService. The user id and household come from the session
 * that enqueued the job, not from the request body.
 */
@Injectable()
export class NutritionImportAuthorizer {
  constructor(
    private readonly users: UserRepository,
    private readonly authorization: AuthorizationService,
  ) {}

  async assertCanImport(
    userId: string,
    activeHouseholdId: string | null,
  ): Promise<void> {
    let user;
    try {
      user = await this.users.findById(userId);
    } catch (error: unknown) {
      if (error instanceof InvalidUserInputError) {
        throw new NutritionImportForbiddenError();
      }
      throw error;
    }
    if (user === null || !user.active || user.role !== 'ADMIN') {
      throw new NutritionImportForbiddenError();
    }

    const decision = await this.authorization.authorizeReferenceImport({
      userId: user.id,
      activeHouseholdId,
    });
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
  }
}
