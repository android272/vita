import {
  PANTRY_CYCLE_MESSAGE,
  PANTRY_SELF_PARENT_MESSAGE,
  PantryCycleError,
  PantryInputError,
} from './pantry.error.js';
import type { PantryLocationNode, PantryLocationRecord } from './pantry.js';

export interface LocationParent {
  id: string;
  parentId: string | null;
}

export function assertReparent(
  locationId: string,
  parentId: string | null,
  locations: readonly LocationParent[],
): void {
  if (parentId === null) {
    return;
  }
  if (parentId === locationId) {
    throw new PantryCycleError(PANTRY_SELF_PARENT_MESSAGE);
  }
  const parents = new Map(
    locations.map((location) => [location.id, location.parentId]),
  );
  if (!parents.has(parentId)) {
    throw new PantryInputError('Parent location was not found.');
  }
  const seen = new Set<string>();
  let current: string | null = parentId;
  while (current !== null) {
    if (current === locationId || seen.has(current)) {
      throw new PantryCycleError(PANTRY_CYCLE_MESSAGE);
    }
    seen.add(current);
    if (seen.size > locations.length) {
      throw new PantryCycleError(PANTRY_CYCLE_MESSAGE);
    }
    const next = parents.get(current);
    current = next === undefined ? null : next;
  }
}

export function assertMoveTarget(
  locationId: string,
  targetId: string,
  locations: readonly LocationParent[],
): void {
  if (!locations.some((location) => location.id === targetId)) {
    throw new PantryInputError('Move target was not found.');
  }
  if (
    targetId === locationId ||
    isDescendant(locationId, targetId, locations)
  ) {
    throw new PantryInputError(
      'Move target cannot be the location being deleted or one of its child locations.',
    );
  }
}

/** Parents before children. A missing parent is shown at the root. */
export function buildLocationTree(
  locations: readonly PantryLocationRecord[],
): PantryLocationNode[] {
  const sorted = [...locations].sort(compareLocations);
  const ids = new Set(locations.map((location) => location.id));
  const byParent = new Map<string | null, PantryLocationRecord[]>();
  for (const location of sorted) {
    const parentId =
      location.parentId !== null && ids.has(location.parentId)
        ? location.parentId
        : null;
    const list = byParent.get(parentId) ?? [];
    list.push(location);
    byParent.set(parentId, list);
  }
  const build = (
    parentId: string | null,
    stack: Set<string>,
  ): PantryLocationNode[] => {
    const children = byParent.get(parentId) ?? [];
    return children.map((location) => {
      if (stack.has(location.id)) {
        throw new PantryCycleError(PANTRY_CYCLE_MESSAGE);
      }
      stack.add(location.id);
      const node: PantryLocationNode = {
        ...location,
        children: build(location.id, stack),
      };
      stack.delete(location.id);
      return node;
    });
  };
  return build(null, new Set());
}

export function flattenLocationTree(
  nodes: readonly PantryLocationNode[],
): PantryLocationRecord[] {
  const flat: PantryLocationRecord[] = [];
  const walk = (node: PantryLocationNode): void => {
    const { children, ...location } = node;
    flat.push(location);
    for (const child of children) {
      walk(child);
    }
  };
  for (const node of nodes) {
    walk(node);
  }
  return flat;
}

function isDescendant(
  ancestorId: string,
  candidateId: string,
  locations: readonly LocationParent[],
): boolean {
  const children = new Map<string, string[]>();
  for (const location of locations) {
    if (location.parentId === null) {
      continue;
    }
    const list = children.get(location.parentId) ?? [];
    list.push(location.id);
    children.set(location.parentId, list);
  }
  const stack = [...(children.get(ancestorId) ?? [])];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop();
    if (id === undefined || seen.has(id)) {
      continue;
    }
    if (id === candidateId) {
      return true;
    }
    seen.add(id);
    stack.push(...(children.get(id) ?? []));
  }
  return false;
}

function compareLocations(
  left: PantryLocationRecord,
  right: PantryLocationRecord,
): number {
  return (
    left.sortOrder - right.sortOrder ||
    left.name.localeCompare(right.name) ||
    left.id.localeCompare(right.id)
  );
}
