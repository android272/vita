import { Inject, Injectable } from '@nestjs/common';
import type {
  AuthorizationRequest,
  PermissionResource,
  RecordOwnership,
} from '@vita/contracts';
import { isAuthenticatedUser } from '../auth/auth-user.js';
import { rethrowAsHttp } from '../registry/http-errors.js';
import { CORE_SETTING_OWNER } from '../settings/setting-key.js';
import {
  AuthorizationDeniedError,
  authorizationHttpException,
  denyAuthorization,
  type AuthorizationAllowance,
  type AuthorizationDecision,
  type AuthorizationDenial,
} from './authorization-decision.js';
import { HOUSEHOLD_ACCESS, type HouseholdAccess } from './household-access.js';
import { MODULE_ACCESS, type ModuleAccess } from './module-access.js';
import {
  AUTHORIZATION_POLICY,
  type AuthorizationPolicy,
  type OpenHouseholdFacts,
} from './open-household-policy.js';
import {
  CORE_FILE_MODULE_ID,
  CORE_FILE_PERMISSIONS,
  FILE_NOT_FOUND_MESSAGE,
  fileOutsideScope,
  type FileAssetScope,
} from './file-access.js';
import { FILE_ASSET_RESOURCE } from './shopping-visibility.js';
import {
  CORE_REFERENCE_MODULE_ID,
  CORE_REFERENCE_PERMISSIONS,
  NUTRITION_IMPORT_PERMISSION,
  REFERENCE_DATA_READ_PERMISSION,
  REFERENCE_DATA_WRITE_PERMISSION,
  REFERENCE_ENTITY_RESOURCE,
} from './reference-import-access.js';

/**
 * Server principal. Fill this from the session, or from an actor the server
 * recorded when that person was signed in. Never from a client body.
 */
export interface AuthorizationPrincipal {
  userId: string | null;
  activeHouseholdId: string | null;
}

/** Active household the server already trusts, plus an optional client claim. */
export interface SessionAuthorization {
  activeHouseholdId: string | null;
  /**
   * Set only when the client sent a household id.
   * A value that differs from `activeHouseholdId` is rejected.
   */
  clientHouseholdId?: string;
}

/** A permission check. `resource` is set for a single record, such as a shopping item. */
export interface AuthorizationCheck {
  moduleId: string;
  permission: string;
  resource?: PermissionResource;
  ownership?: RecordOwnership;
  sensitivity?: 'STANDARD' | 'SENSITIVE';
  clientHouseholdId?: string;
}

export interface FileDownloadCheck extends AuthorizationCheck {
  assetId: string;
}

/** Core file read or write. `asset` is set once the row has been loaded. */
export interface FileAccessCheck {
  permission: string;
  asset?: FileAssetScope;
  clientHouseholdId?: string;
}

/**
 * Vita Core authorization.
 * `authorize` evaluates the policy bound to `AUTHORIZATION_POLICY`.
 * Call sites stay on these methods when Core v2 swaps the policy.
 * `@RequireModule` remains the HTTP enablement gate. This service does not
 * replace it and does not replace `AdminGuard`.
 */
@Injectable()
export class AuthorizationService {
  constructor(
    @Inject(MODULE_ACCESS) private readonly modules: ModuleAccess,
    @Inject(HOUSEHOLD_ACCESS) private readonly members: HouseholdAccess,
    @Inject(AUTHORIZATION_POLICY) private readonly policy: AuthorizationPolicy,
  ) {}

  /**
   * Evaluates one permission.
   * `request.userId` and `request.householdId` must already be the server
   * principal. `session.activeHouseholdId` is that same household. A
   * `clientHouseholdId`, or a request household that differs, is rejected.
   */
  async authorize(
    request: AuthorizationRequest,
    session: SessionAuthorization,
  ): Promise<AuthorizationDecision> {
    if (request.userId.trim() === '') {
      return this.policy.decide({
        ...factsFor(request, session),
        moduleRegistered: false,
        moduleEnabled: false,
        declaredPermissions: [],
        isActiveMember: false,
      });
    }

    const moduleAccess = await this.modules.describe(request.moduleId);
    const isActiveMember = await this.membershipOf(request, session);
    return this.policy.decide({
      ...factsFor(request, session),
      moduleRegistered: moduleAccess.registered,
      moduleEnabled: moduleAccess.enabled,
      declaredPermissions: moduleAccess.permissions,
      isActiveMember,
    });
  }

  /**
   * Check a Vita Core setting permission (`core.<name>`).
   * `core` is not a product module and `authorize` still denies that id.
   * `declaredPermissions` is the core settings catalog, not a client list.
   * A core setting does not grant a product-module permission.
   */
  async authorizeCoreSetting(
    request: AuthorizationRequest,
    session: SessionAuthorization,
    declaredPermissions: readonly string[],
  ): Promise<AuthorizationDecision> {
    if (request.userId.trim() === '') {
      return this.policy.decide({
        ...factsFor(request, session),
        moduleRegistered: false,
        moduleEnabled: false,
        declaredPermissions: [],
        isActiveMember: false,
      });
    }
    if (request.moduleId !== CORE_SETTING_OWNER) {
      return denyAuthorization({
        reason: 'module-not-registered',
        message: `Module ${request.moduleId} is not registered.`,
        moduleId: request.moduleId,
        permission: request.permission,
      });
    }
    const isActiveMember = await this.membershipOf(request, session);
    return this.policy.decide({
      ...factsFor(request, session),
      moduleRegistered: true,
      moduleEnabled: true,
      declaredPermissions,
      isActiveMember,
    });
  }

  /** Throws `AuthorizationDeniedError` when the policy denies. */
  async assertAuthorized(
    request: AuthorizationRequest,
    session: SessionAuthorization,
  ): Promise<AuthorizationAllowance> {
    const decision = await this.authorize(request, session);
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
    return decision;
  }

  /**
   * API handler integration.
   * The user and active household come from the session `SessionGuard` attached.
   * A disabled module route still ends at `@RequireModule` with 404 before this runs.
   * Registry outages use the same 503 as that guard.
   */
  async authorizeHandler(
    request: { user?: unknown },
    check: AuthorizationCheck,
  ): Promise<AuthorizationAllowance> {
    const principal = principalFromRequest(request);
    try {
      return await this.assertAuthorized(
        ...callFromPrincipal(principal, check),
      );
    } catch (error: unknown) {
      if (error instanceof AuthorizationDeniedError) {
        throw authorizationHttpException(denialFromError(error));
      }
      rethrowAsHttp(error);
    }
  }

  authorizeCommand(
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> {
    return this.authorizePrincipal(principal, check);
  }

  authorizeWidget(
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> {
    return this.authorizePrincipal(principal, check);
  }

  authorizeSearch(
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> {
    return this.authorizePrincipal(principal, check);
  }

  authorizeSubscriber(
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> {
    return this.authorizePrincipal(principal, check);
  }

  authorizeJob(
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> {
    return this.authorizePrincipal(principal, check);
  }

  /**
   * File download check for a module permission.
   * The asset id is recorded on the request.
   * Byte access goes through `FileAssetService`, which calls `authorizeFileAccess`.
   */
  authorizeFileDownload(
    principal: AuthorizationPrincipal,
    check: FileDownloadCheck,
  ): Promise<AuthorizationDecision> {
    return this.authorizePrincipal(principal, {
      moduleId: check.moduleId,
      permission: check.permission,
      resource: { type: FILE_ASSET_RESOURCE, id: check.assetId },
      ...(check.clientHouseholdId === undefined
        ? {}
        : { clientHouseholdId: check.clientHouseholdId }),
    });
  }

  /**
   * Core file check. `core` is not a product module.
   * When `asset` is set, another household is denied, and a personal file
   * (`userId` set) is denied for every other user. A URL or asset id is not
   * enough: this method still requires an active household member.
   */
  async authorizeFileAccess(
    principal: AuthorizationPrincipal,
    check: FileAccessCheck,
  ): Promise<AuthorizationDecision> {
    const request: AuthorizationRequest = {
      userId: principal.userId ?? '',
      householdId: principal.activeHouseholdId,
      moduleId: CORE_FILE_MODULE_ID,
      permission: check.permission,
    };
    if (check.asset !== undefined) {
      request.resource = { type: FILE_ASSET_RESOURCE, id: check.asset.assetId };
    }
    const session: SessionAuthorization = {
      activeHouseholdId: principal.activeHouseholdId,
    };
    if (check.clientHouseholdId !== undefined) {
      session.clientHouseholdId = check.clientHouseholdId;
    }
    const decision = await this.authorizeDeclaredCore(
      request,
      session,
      CORE_FILE_MODULE_ID,
      CORE_FILE_PERMISSIONS,
    );
    if (!decision.allowed || check.asset === undefined) {
      return decision;
    }
    const householdId = decision.request.householdId;
    if (
      householdId === null ||
      fileOutsideScope(check.asset, decision.request.userId, householdId)
    ) {
      return denyAuthorization({
        reason: 'file-asset-hidden',
        message: FILE_NOT_FOUND_MESSAGE,
        moduleId: CORE_FILE_MODULE_ID,
        permission: check.permission,
      });
    }
    return decision;
  }

  private authorizePrincipal(
    principal: AuthorizationPrincipal,
    check: AuthorizationCheck,
  ): Promise<AuthorizationDecision> {
    return this.authorize(...callFromPrincipal(principal, check));
  }

  /**
   * Instance-wide USDA import. `core` is not a product module.
   * An active household member is required. Instance role `ADMIN` is a
   * separate check in `NutritionImportAuthorizer`, the same gate as
   * `AdminGuard`, because this policy does not read `User.role`.
   */
  authorizeReferenceImport(
    principal: AuthorizationPrincipal,
  ): Promise<AuthorizationDecision> {
    const request: AuthorizationRequest = {
      userId: principal.userId ?? '',
      householdId: principal.activeHouseholdId,
      moduleId: CORE_REFERENCE_MODULE_ID,
      permission: NUTRITION_IMPORT_PERMISSION,
    };
    return this.authorizeDeclaredCore(
      request,
      { activeHouseholdId: principal.activeHouseholdId },
      CORE_REFERENCE_MODULE_ID,
      CORE_REFERENCE_PERMISSIONS,
    );
  }

  /**
   * Core reference-data check. `core` is not a product module.
   * Custom household rows pass HOUSEHOLD ownership so grants and privacy
   * locks apply. Imported rows omit ownership and stay instance-wide.
   */
  authorizeReferenceData(
    principal: AuthorizationPrincipal,
    check: {
      action: 'read' | 'write';
      resourceId?: string;
      ownership?: RecordOwnership;
    },
  ): Promise<AuthorizationDecision> {
    const permission =
      check.action === 'read'
        ? REFERENCE_DATA_READ_PERMISSION
        : REFERENCE_DATA_WRITE_PERMISSION;
    const request: AuthorizationRequest = {
      userId: principal.userId ?? '',
      householdId: principal.activeHouseholdId,
      moduleId: CORE_REFERENCE_MODULE_ID,
      permission,
    };
    if (check.resourceId !== undefined) {
      request.resource = {
        type: REFERENCE_ENTITY_RESOURCE,
        id: check.resourceId,
      };
    }
    if (check.ownership !== undefined) {
      request.ownership = check.ownership;
    }
    return this.authorizeDeclaredCore(
      request,
      { activeHouseholdId: principal.activeHouseholdId },
      CORE_REFERENCE_MODULE_ID,
      CORE_REFERENCE_PERMISSIONS,
    );
  }

  /**
   * Check a Vita Core permission list. `core` is not a product module, so
   * `authorize` would report it as unregistered. `declaredPermissions` is
   * the server catalog, not a client list.
   */
  private async authorizeDeclaredCore(
    request: AuthorizationRequest,
    session: SessionAuthorization,
    expectedModuleId: string,
    declaredPermissions: readonly string[],
  ): Promise<AuthorizationDecision> {
    if (request.userId.trim() === '' || request.moduleId !== expectedModuleId) {
      return this.policy.decide({
        ...factsFor(request, session),
        moduleRegistered: false,
        moduleEnabled: false,
        declaredPermissions: [],
        isActiveMember: false,
      });
    }
    const isActiveMember = await this.membershipOf(request, session);
    return this.policy.decide({
      ...factsFor(request, session),
      moduleRegistered: true,
      moduleEnabled: true,
      declaredPermissions,
      isActiveMember,
    });
  }

  /**
   * Membership is loaded for the session household only.
   * A client household id is never queried.
   */
  private async membershipOf(
    request: AuthorizationRequest,
    session: SessionAuthorization,
  ): Promise<boolean> {
    const userId = request.userId.trim();
    const householdId = session.activeHouseholdId;
    if (userId === '' || householdId === null || householdId.trim() === '') {
      return false;
    }
    return this.members.isActiveMember(userId, householdId);
  }
}

/** Session user attached by `SessionGuard`. A missing user is unauthenticated. */
export function principalFromRequest(request: {
  user?: unknown;
}): AuthorizationPrincipal {
  if (!isAuthenticatedUser(request.user)) {
    return { userId: null, activeHouseholdId: null };
  }
  return {
    userId: request.user.id,
    activeHouseholdId: request.user.activeHousehold?.id ?? null,
  };
}

function factsFor(
  request: AuthorizationRequest,
  session: SessionAuthorization,
): Pick<
  OpenHouseholdFacts,
  'request' | 'activeHouseholdId' | 'clientHouseholdId'
> {
  return {
    request,
    activeHouseholdId: session.activeHouseholdId,
    ...(session.clientHouseholdId === undefined
      ? {}
      : { clientHouseholdId: session.clientHouseholdId }),
  };
}

function callFromPrincipal(
  principal: AuthorizationPrincipal,
  check: AuthorizationCheck,
): [AuthorizationRequest, SessionAuthorization] {
  const request: AuthorizationRequest = {
    userId: principal.userId ?? '',
    householdId: principal.activeHouseholdId,
    moduleId: check.moduleId,
    permission: check.permission,
  };
  if (check.resource !== undefined) {
    request.resource = check.resource;
  }
  if (check.ownership !== undefined) {
    request.ownership = check.ownership;
  }
  if (check.sensitivity !== undefined) {
    request.sensitivity = check.sensitivity;
  } else if (check.ownership?.sensitivity !== undefined) {
    request.sensitivity = check.ownership.sensitivity;
  }
  const session: SessionAuthorization = {
    activeHouseholdId: principal.activeHouseholdId,
  };
  if (check.clientHouseholdId !== undefined) {
    session.clientHouseholdId = check.clientHouseholdId;
  }
  return [request, session];
}

function denialFromError(error: AuthorizationDeniedError): AuthorizationDenial {
  return {
    allowed: false,
    reason: error.reason,
    message: error.message,
    moduleId: error.moduleId,
    permission: error.permission,
  };
}
