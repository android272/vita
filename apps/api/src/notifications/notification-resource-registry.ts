import { Injectable } from '@nestjs/common';
import type { NotificationResourceResolver } from './notification-types.js';

/**
 * Modules register how to load the current record behind a notification.
 * Core does not keep a list of module ids.
 */
@Injectable()
export class NotificationResourceRegistry {
  private readonly resolvers = new Map<string, NotificationResourceResolver>();

  register(resolver: NotificationResourceResolver): void {
    const resourceType = resolver.resourceType.trim();
    if (resourceType === '') {
      throw new Error('Notification resource type is required.');
    }
    if (this.resolvers.has(resourceType)) {
      throw new Error(
        `Notification resource resolver for "${resourceType}" is already registered.`,
      );
    }
    this.resolvers.set(resourceType, resolver);
  }

  get(resourceType: string): NotificationResourceResolver | undefined {
    return this.resolvers.get(resourceType);
  }
}
