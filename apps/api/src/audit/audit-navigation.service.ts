import { Injectable } from '@nestjs/common';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';
import { AuditResourceRegistry } from './audit-resource-registry.js';
import { AuditService } from './audit.service.js';
import type { AuditNavigationDescriptor } from './audit-types.js';

/**
 * Resolve an audit entry to its resource with a fresh authorization check.
 * Deleted or unauthorized resources return a non-content descriptor.
 */
@Injectable()
export class AuditNavigationService {
  constructor(
    private readonly audit: AuditService,
    private readonly resources: AuditResourceRegistry,
  ) {}

  async resolve(
    principal: AuthorizationPrincipal,
    eventId: string,
  ): Promise<AuditNavigationDescriptor | null> {
    if (principal.userId === null || principal.userId.trim() === '') {
      return null;
    }
    const event = await this.audit.findVisible(principal.userId, eventId);
    if (event === null) {
      return null;
    }
    const base = {
      eventId: event.id,
      moduleId: event.moduleId,
      resourceType: event.resourceType,
      resourceId: event.resourceId,
    };
    if (event.resourceId === null) {
      return {
        ...base,
        available: false,
        href: null,
        status: 'unavailable',
      };
    }
    const resolver = this.resources.get(event.resourceType);
    if (resolver === undefined) {
      return {
        ...base,
        available: false,
        href: null,
        status: 'unavailable',
      };
    }
    const lookup = await resolver.resolve(principal, event.resourceId);
    if (lookup.status !== 'available') {
      return {
        ...base,
        available: false,
        href: null,
        status: lookup.status,
      };
    }
    return {
      ...base,
      available: true,
      href: lookup.href,
      status: 'available',
    };
  }
}
