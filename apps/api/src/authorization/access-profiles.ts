import type { AccessProfile, ModuleCapability } from '@vita/contracts';

export const BUILTIN_PROFILE_NONE = 'none';
export const BUILTIN_PROFILE_VIEW_ONLY = 'view-only';
export const BUILTIN_PROFILE_COLLABORATE = 'collaborate';
export const BUILTIN_PROFILE_FULL_MANAGEMENT = 'full-management';

export interface ProfileCatalog {
  permissions: readonly string[];
  capabilities: readonly ModuleCapability[];
  accessProfiles: readonly AccessProfile[];
}

/**
 * Map a user-facing access profile onto internal module primitives.
 * Unknown profiles grant nothing. Sharing never invents a permission the
 * module did not declare.
 */
export function permissionsForProfile(
  profileId: string,
  catalog: ProfileCatalog,
): string[] {
  const declared = new Set(catalog.permissions);
  const profile = catalog.accessProfiles.find(
    (entry) => entry.id === profileId,
  );
  if (profile !== undefined) {
    return unique(
      profile.capabilities.flatMap((capabilityId) => {
        const capability = catalog.capabilities.find(
          (entry) => entry.id === capabilityId,
        );
        return capability === undefined ? [] : [...capability.permissions];
      }),
    ).filter((permission) => declared.has(permission));
  }
  return builtinProfilePermissions(profileId, catalog.permissions);
}

export function builtinProfilePermissions(
  profileId: string,
  declared: readonly string[],
): string[] {
  const read = declared.filter((permission) => permission.endsWith(':read'));
  const write = declared.filter((permission) => permission.endsWith(':write'));
  switch (profileId) {
    case BUILTIN_PROFILE_NONE:
      return [];
    case BUILTIN_PROFILE_VIEW_ONLY:
      return [...read];
    case BUILTIN_PROFILE_COLLABORATE:
    case BUILTIN_PROFILE_FULL_MANAGEMENT:
      return unique([...read, ...write]);
    default:
      return [];
  }
}

/** Intersection used when a share or manager grant narrows module access. */
export function narrowPermissions(
  granted: readonly string[],
  ceiling: readonly string[],
): string[] {
  const allowed = new Set(ceiling);
  return unique(granted.filter((permission) => allowed.has(permission)));
}

export function unique(values: readonly string[]): string[] {
  return [...new Set(values)];
}
