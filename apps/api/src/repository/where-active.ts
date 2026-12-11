/** Read filter that hides soft-deleted user-data rows. */
export const notDeleted = { deletedAt: null } as const;

/**
 * Merges a where clause with the soft-delete filter.
 * `deletedAt: null` wins, so a caller cannot accidentally include deleted rows.
 */
export function whereNotDeleted<T extends object>(
  where?: T,
): T & { deletedAt: null } {
  return {
    ...(where ?? ({} as T)),
    deletedAt: null,
  };
}
