export type LastAdminAction = 'demote' | 'deactivate';

export class LastActiveAdminError extends Error {
  readonly action: LastAdminAction;

  constructor(action: LastAdminAction) {
    super(
      action === 'demote'
        ? 'The last active instance admin cannot be demoted.'
        : 'The last active instance admin cannot be deactivated.',
    );
    this.name = 'LastActiveAdminError';
    this.action = action;
  }
}

export interface LastAdminCheck {
  /** Users with instance role ADMIN and active true, including the target. */
  activeAdminCount: number;
  targetIsActiveAdmin: boolean;
  /** False when this change demotes or deactivates the target. */
  remainsActiveAdmin: boolean;
}

/**
 * True when the change would leave the instance with no active admin.
 * The count has to be read inside the same transaction as the write.
 */
export function removesLastActiveAdmin(input: LastAdminCheck): boolean {
  if (!Number.isInteger(input.activeAdminCount) || input.activeAdminCount < 0) {
    throw new Error('Active admin count is invalid.');
  }
  return (
    input.targetIsActiveAdmin &&
    !input.remainsActiveAdmin &&
    input.activeAdminCount <= 1
  );
}
