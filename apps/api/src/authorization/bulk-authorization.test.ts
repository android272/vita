import { describe, expect, it } from 'vitest';
import {
  mutateAuthorizedRecords,
  selectAuthorizedRecords,
} from './bulk-authorization.js';

describe('bulk authorization', () => {
  it('never mutates or deletes a record the caller cannot see', async () => {
    const mutated: string[] = [];
    const records = [
      { id: 'visible', owner: 'a' },
      { id: 'hidden', owner: 'b' },
    ];
    const count = await mutateAuthorizedRecords(
      records,
      async (record) => record.owner === 'a',
      async (record) => {
        mutated.push(record.id);
      },
    );
    expect(count).toBe(1);
    expect(mutated).toEqual(['visible']);
  });

  it('omits unauthorized rows from a bulk selection', async () => {
    const visible = await selectAuthorizedRecords(
      ['keep', 'drop'],
      async (id) => id === 'keep',
    );
    expect(visible).toEqual(['keep']);
  });
});
