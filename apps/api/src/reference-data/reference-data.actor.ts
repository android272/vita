import { ReferenceDataActorRequiredError } from './reference-data.errors.js';

export interface ReferenceDataUserActor {
  kind: 'user';
  userId: string;
  householdId: string;
}

export interface ReferenceDataSystemActor {
  kind: 'system';
  process: string;
  userId?: string | null;
}

export type ReferenceDataActor =
  ReferenceDataUserActor | ReferenceDataSystemActor;

export function requireActor(
  actor: ReferenceDataActor | null | undefined,
): ReferenceDataActor {
  if (actor === null || actor === undefined) {
    throw new ReferenceDataActorRequiredError();
  }
  if (actor.kind === 'user') {
    if (actor.userId.trim() === '' || actor.householdId.trim() === '') {
      throw new ReferenceDataActorRequiredError();
    }
    return actor;
  }
  if (actor.process.trim() === '') {
    throw new ReferenceDataActorRequiredError();
  }
  return actor;
}

export function actorHouseholdId(actor: ReferenceDataActor): string | null {
  return actor.kind === 'user' ? actor.householdId : null;
}

export function actorUserId(actor: ReferenceDataActor): string | null {
  if (actor.kind === 'user') {
    return actor.userId;
  }
  const userId = actor.userId?.trim() ?? '';
  return userId === '' ? null : userId;
}
