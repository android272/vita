/** Reads a Prisma known-request error code without importing the generated client. */
export function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }
  const candidate = error as { code?: unknown; name?: unknown };
  if (candidate.name !== 'PrismaClientKnownRequestError') {
    return undefined;
  }
  return typeof candidate.code === 'string' ? candidate.code : undefined;
}

export function isUniqueConstraintError(error: unknown): boolean {
  return prismaErrorCode(error) === 'P2002';
}

export function isForeignKeyConstraintError(error: unknown): boolean {
  return prismaErrorCode(error) === 'P2003';
}

/**
 * Column or constraint names from a unique-constraint error.
 * Prisma's PostgreSQL driver adapter omits `meta.target` and names the
 * constraint in the message, for example `User_email_key`.
 */
export function uniqueConstraintFields(error: unknown): string[] {
  if (
    !isUniqueConstraintError(error) ||
    typeof error !== 'object' ||
    error === null
  ) {
    return [];
  }
  const target = (error as { meta?: { target?: unknown } }).meta?.target;
  if (typeof target === 'string' && target !== '') {
    return [target];
  }
  if (Array.isArray(target)) {
    const fields = target.filter(
      (field): field is string => typeof field === 'string' && field !== '',
    );
    if (fields.length > 0) {
      return fields;
    }
  }
  if (!(error instanceof Error)) {
    return [];
  }
  const named = error.message.match(/constraint: `([^`]+)`/u);
  const constraint = named?.[1];
  return constraint === undefined || constraint === '' ? [] : [constraint];
}
