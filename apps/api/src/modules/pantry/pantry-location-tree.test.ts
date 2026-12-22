import { describe, expect, it } from 'vitest';
import {
  PANTRY_CYCLE_MESSAGE,
  PANTRY_SELF_PARENT_MESSAGE,
  PantryCycleError,
  PantryInputError,
} from './pantry.error.js';
import {
  assertMoveTarget,
  assertReparent,
  buildLocationTree,
} from './pantry-location-tree.js';
import type { PantryLocationRecord } from './pantry.js';

const now = new Date('2026-12-22T00:00:00.000Z');

describe('pantry location tree', () => {
  it('rejects a location that is its own parent', () => {
    expect(() =>
      assertReparent('garage', 'garage', [{ id: 'garage', parentId: null }]),
    ).toThrow(PantryCycleError);
    expect(() =>
      assertReparent('garage', 'garage', [{ id: 'garage', parentId: null }]),
    ).toThrow(PANTRY_SELF_PARENT_MESSAGE);
  });

  it('rejects a cycle through a child location', () => {
    const locations = [
      { id: 'garage', parentId: null },
      { id: 'freezer', parentId: 'garage' },
    ];

    expect(() => assertReparent('garage', 'freezer', locations)).toThrow(
      PANTRY_CYCLE_MESSAGE,
    );
  });

  it('rejects a move target inside the location being deleted', () => {
    const locations = [
      { id: 'garage', parentId: null },
      { id: 'freezer', parentId: 'garage' },
      { id: 'kitchen', parentId: null },
    ];

    expect(() => assertMoveTarget('garage', 'freezer', locations)).toThrow(
      PantryInputError,
    );
    expect(() =>
      assertMoveTarget('garage', 'kitchen', locations),
    ).not.toThrow();
    expect(() => assertMoveTarget('garage', 'missing', locations)).toThrow(
      'Move target was not found.',
    );
  });

  it('nests child locations under their parent', () => {
    const tree = buildLocationTree([
      location('freezer', 'Chest Freezer', 0, 'garage'),
      location('pantry', 'Pantry', 0, null),
      location('garage', 'Garage', 1, null),
    ]);

    expect(tree.map((node) => node.name)).toEqual(['Pantry', 'Garage']);
    expect(tree[1]?.children.map((node) => node.name)).toEqual([
      'Chest Freezer',
    ]);
    expect(tree[0]?.children).toEqual([]);
  });
});

function location(
  id: string,
  name: string,
  sortOrder: number,
  parentId: string | null,
): PantryLocationRecord {
  return {
    id,
    householdId: 'home',
    name,
    sortOrder,
    parentId,
    createdById: null,
    createdAt: now,
    updatedAt: now,
  };
}
