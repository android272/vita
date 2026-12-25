import { Inject, Injectable, Optional } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { userActor } from '../audit/audit-types.js';
import { AuthorizationDeniedError } from '../authorization/authorization-decision.js';
import {
  AuthorizationService,
  type AuthorizationPrincipal,
} from '../authorization/authorization.service.js';
import { isSensitive } from '../sensitivity/sensitivity-rule.js';
import {
  EXPORT_CATALOG,
  type ExportCatalog,
  type ExportRecord,
} from './export-types.js';

export class ExportNotFoundError extends Error {
  constructor() {
    super('Record was not found.');
    this.name = 'ExportNotFoundError';
  }
}

/**
 * Core export path. Every download of a record projection re-checks
 * authorization, omits unauthorized records, and writes an EXPORTED audit row.
 */
@Injectable()
export class ExportService {
  constructor(
    @Inject(EXPORT_CATALOG) private readonly catalog: ExportCatalog,
    private readonly authorization: AuthorizationService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async exportRecord(
    principal: AuthorizationPrincipal,
    moduleId: string,
    resourceType: string,
    resourceId: string,
  ): Promise<ExportRecord> {
    const exporter = this.catalog
      .exporters()
      .find(
        (entry) =>
          entry.moduleId === moduleId && entry.resourceType === resourceType,
      );
    if (exporter === undefined) {
      throw new ExportNotFoundError();
    }
    const loaded = await exporter.load(principal, resourceId);
    if (loaded === null) {
      throw new ExportNotFoundError();
    }
    const decision = await this.authorization.authorize(
      {
        userId: principal.userId ?? '',
        householdId: principal.activeHouseholdId,
        moduleId,
        permission: exporter.permission,
        resource: { type: resourceType, id: resourceId },
        ownership: loaded.ownership,
        sensitivity: loaded.sensitivity,
      },
      { activeHouseholdId: principal.activeHouseholdId },
    );
    if (!decision.allowed) {
      throw new AuthorizationDeniedError(decision);
    }
    if (this.audit !== undefined && principal.userId !== null) {
      await this.audit.recordExport({
        actor: userActor(principal.userId),
        resourceType,
        resourceId,
        moduleId,
        householdId: loaded.householdId,
        ownerUserId: loaded.ownerUserId,
        sensitivity: loaded.sensitivity,
        metadata: { sensitive: isSensitive(loaded.sensitivity) },
      });
      if (isSensitive(loaded.sensitivity)) {
        await this.audit.recordRead({
          actor: userActor(principal.userId),
          resourceType,
          resourceId,
          moduleId,
          householdId: loaded.householdId,
          ownerUserId: loaded.ownerUserId,
          sensitivity: 'SENSITIVE',
          readKind: 'sensitive',
        });
      }
    }
    return loaded;
  }
}
