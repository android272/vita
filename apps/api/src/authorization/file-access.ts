/** Module id used for Core file checks. `core` is not a product module. */
export const CORE_FILE_MODULE_ID = 'core';

export const FILE_READ_PERMISSION = 'files:read';

export const FILE_WRITE_PERMISSION = 'files:write';

export const CORE_FILE_PERMISSIONS = [
  FILE_READ_PERMISSION,
  FILE_WRITE_PERMISSION,
] as const;

export type CoreFilePermission = (typeof CORE_FILE_PERMISSIONS)[number];

/** Same message as a missing row, so a hidden file does not reveal that it exists. */
export const FILE_NOT_FOUND_MESSAGE = 'File was not found.';

/**
 * Scope stored on the FileAsset row.
 * `userId` null means the household shares the file.
 */
export interface FileAssetScope {
  assetId: string;
  householdId: string;
  userId: string | null;
}

export function isCoreFilePermission(
  value: string,
): value is CoreFilePermission {
  return (CORE_FILE_PERMISSIONS as readonly string[]).includes(value);
}

/**
 * True when this caller must not read or delete the asset.
 * Another household is denied. A personal file is denied for every other user.
 */
export function fileOutsideScope(
  scope: FileAssetScope,
  userId: string,
  householdId: string,
): boolean {
  if (scope.assetId.trim() === '') {
    return true;
  }
  if (!sameScopeId(scope.householdId, householdId)) {
    return true;
  }
  if (scope.userId !== null && !sameScopeId(scope.userId, userId)) {
    return true;
  }
  return false;
}

/**
 * True when this caller must not finish a pending upload.
 * The personal owner may complete it. The creator may also complete a file
 * they uploaded for that owner, without gaining read access.
 */
export function fileCompleteOutsideScope(
  scope: FileAssetScope,
  userId: string,
  householdId: string,
  createdById: string | null,
): boolean {
  if (!fileOutsideScope(scope, userId, householdId)) {
    return false;
  }
  if (
    scope.assetId.trim() === '' ||
    !sameScopeId(scope.householdId, householdId)
  ) {
    return true;
  }
  return createdById === null || !sameScopeId(createdById, userId);
}

/** Compare ids ignoring case and surrounding space. Empty is not an id. */
export function sameScopeId(
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  return scopeKey(left) === scopeKey(right);
}

function scopeKey(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim().toLowerCase();
  return trimmed === '' ? null : trimmed;
}
