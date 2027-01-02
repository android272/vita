import type { ReferenceEntity } from '../generated/prisma/client.js';
import type { ReferenceDataActor } from './reference-data.actor.js';
import { ReferenceDataAuthorizer } from './reference-data.authorizer.js';
import { ReferenceDataNotFoundError } from './reference-data.errors.js';

export async function requireVisibleEntity(
  authorizer: ReferenceDataAuthorizer,
  actor: ReferenceDataActor,
  entity: ReferenceEntity | null,
  id: string,
  action: 'read' | 'write' = 'read',
): Promise<ReferenceEntity> {
  if (entity === null) {
    throw new ReferenceDataNotFoundError(id);
  }
  const allowed = await authorizer.canAccessCustomEntity(actor, entity, action);
  if (!allowed) {
    throw new ReferenceDataNotFoundError(id);
  }
  return entity;
}

export async function filterVisibleEntities(
  authorizer: ReferenceDataAuthorizer,
  actor: ReferenceDataActor,
  entities: readonly ReferenceEntity[],
): Promise<ReferenceEntity[]> {
  const visible: ReferenceEntity[] = [];
  for (const entity of entities) {
    if (await authorizer.canAccessCustomEntity(actor, entity, 'read')) {
      visible.push(entity);
    }
  }
  return visible;
}
