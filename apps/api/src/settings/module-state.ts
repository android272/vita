import type {
  ModuleDisabledState,
  ModuleHiddenState,
  ModuleLockedState,
  UserModulePrivacyState,
} from '@vita/types';

/** Admin Disabled, taken from `InstanceModule.enabled`. Not a privacy flag. */
export function moduleDisabledState(
  moduleId: string,
  enabled: boolean,
): ModuleDisabledState {
  return { kind: 'disabled', moduleId, enabled };
}

/** That user's lock. Not `InstanceModule.enabled`. */
export function moduleLockedState(
  privacy: UserModulePrivacyState,
): ModuleLockedState {
  return {
    kind: 'locked',
    userId: privacy.userId,
    householdId: privacy.householdId,
    moduleId: privacy.moduleId,
    locked: privacy.locked,
  };
}

/** That user's hidden flag. Not `InstanceModule.enabled`. */
export function moduleHiddenState(
  privacy: UserModulePrivacyState,
): ModuleHiddenState {
  return {
    kind: 'hidden',
    userId: privacy.userId,
    householdId: privacy.householdId,
    moduleId: privacy.moduleId,
    hidden: privacy.hidden,
  };
}
