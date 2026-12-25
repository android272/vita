/**
 * Standing rule: a bulk action never mutates or deletes a record the
 * caller cannot see. Unauthorized rows are omitted. The caller does not
 * learn that a hidden id existed.
 */
export async function selectAuthorizedRecords<T>(
  records: readonly T[],
  canSee: (record: T) => Promise<boolean>,
): Promise<T[]> {
  const visible: T[] = [];
  for (const record of records) {
    if (await canSee(record)) {
      visible.push(record);
    }
  }
  return visible;
}

export async function mutateAuthorizedRecords<T>(
  records: readonly T[],
  canSee: (record: T) => Promise<boolean>,
  mutate: (record: T) => Promise<void>,
): Promise<number> {
  const visible = await selectAuthorizedRecords(records, canSee);
  for (const record of visible) {
    await mutate(record);
  }
  return visible.length;
}
