import { Injectable } from '@nestjs/common';
import type { AuthorizationPrincipal } from '../authorization/authorization.service.js';
import type { AuditNavigationStatus } from './audit-types.js';

export interface AuditResourceLookup {
  status: AuditNavigationStatus;
  href: string | null;
}

export interface AuditResourceResolver {
  resourceType: string;
  resolve(
    principal: AuthorizationPrincipal,
    resourceId: string,
  ): Promise<AuditResourceLookup>;
}

/**
 * Modules register how to re-authorize a stored resource id.
 * Core does not keep a list of module ids.
 */
@Injectable()
export class AuditResourceRegistry {
  private readonly resolvers = new Map<string, AuditResourceResolver>();

  register(resolver: AuditResourceResolver): void {
    const resourceType = resolver.resourceType.trim();
    if (resourceType === '') {
      throw new Error('Audit resource type is required.');
    }
    if (this.resolvers.has(resourceType)) {
      throw new Error(
        `Audit resource resolver for "${resourceType}" is already registered.`,
      );
    }
    this.resolvers.set(resourceType, resolver);
  }

  get(resourceType: string): AuditResourceResolver | undefined {
    return this.resolvers.get(resourceType);
  }
}
