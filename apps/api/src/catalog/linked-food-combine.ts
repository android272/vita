import type { FoodSource } from '../generated/prisma/client.js';

export const LINKED_FOOD_MEMBER_SOURCES = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
] as const;

export type LinkedFoodMemberSource =
  (typeof LINKED_FOOD_MEMBER_SOURCES)[number];

export const DEFAULT_LINKED_FOOD_SOURCE_PRIORITY: LinkedFoodMemberSource[] = [
  'USDA_FDC',
  'CNF',
  'OPEN_FOOD_FACTS',
];

export const LINKED_FOOD_PRIORITY_SETTING_KEY =
  'nutrition.linkedFoodSourcePriority';
export const LINKED_FOOD_WITHDRAWN_SETTING_KEY =
  'nutrition.linkedFoodWithdrawnSources';
export const LINKED_FOOD_REBUILD_STATUS_SETTING_KEY =
  'nutrition.linkedFoodRebuildStatus';
export const LINKED_FOOD_REBUILD_PENDING_SETTING_KEY =
  'nutrition.linkedFoodRebuildPending';

export const LINKED_FOOD_REBUILD_BATCH = 250;

export interface CombineMemberNutrient {
  nutrientId: string;
  amountPer100g: string;
}

export interface CombineMemberPortion {
  description: string;
  gramWeight: string;
  volumeAmount: string | null;
  volumeUnit: string | null;
}

export interface CombineMember {
  foodId: string;
  source: LinkedFoodMemberSource;
  sourceDataset: string | null;
  name: string;
  description: string | null;
  category: string | null;
  nutrients: readonly CombineMemberNutrient[];
  portions: readonly CombineMemberPortion[];
}

export interface CombinedNutrient {
  nutrientId: string;
  amountPer100g: string;
  suppliedSource: LinkedFoodMemberSource;
  suppliedFoodId: string;
}

export interface CombinedPortion {
  position: number;
  description: string;
  gramWeight: string;
  volumeAmount: string | null;
  volumeUnit: string | null;
  suppliedSource: LinkedFoodMemberSource;
  suppliedFoodId: string;
}

export interface CombinedLinkedFood {
  name: string;
  description: string | null;
  category: string | null;
  nutrients: CombinedNutrient[];
  portions: CombinedPortion[];
}

export function isLinkedFoodMemberSource(
  source: string,
): source is LinkedFoodMemberSource {
  return (LINKED_FOOD_MEMBER_SOURCES as readonly string[]).includes(source);
}

export function parseLinkedFoodSourcePriority(
  value: unknown,
): LinkedFoodMemberSource[] {
  if (!Array.isArray(value)) {
    return [...DEFAULT_LINKED_FOOD_SOURCE_PRIORITY];
  }
  const parsed: LinkedFoodMemberSource[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || !isLinkedFoodMemberSource(entry)) {
      return [...DEFAULT_LINKED_FOOD_SOURCE_PRIORITY];
    }
    if (!parsed.includes(entry)) {
      parsed.push(entry);
    }
  }
  for (const source of DEFAULT_LINKED_FOOD_SOURCE_PRIORITY) {
    if (!parsed.includes(source)) {
      parsed.push(source);
    }
  }
  return parsed;
}

export function parseWithdrawnSources(
  value: unknown,
): LinkedFoodMemberSource[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const parsed: LinkedFoodMemberSource[] = [];
  for (const entry of value) {
    if (typeof entry === 'string' && isLinkedFoodMemberSource(entry)) {
      if (!parsed.includes(entry)) {
        parsed.push(entry);
      }
    }
  }
  return parsed;
}

/** Lower is higher priority. Foundation, SR Legacy, unknown, then branded. */
export function usdaDatasetRank(dataset: string | null): number {
  if (dataset === 'foundation_food') {
    return 0;
  }
  if (dataset === 'sr_legacy_food') {
    return 1;
  }
  if (dataset === 'branded_food') {
    return 3;
  }
  return 2;
}

export function compareLinkedFoodMembers(
  left: CombineMember,
  right: CombineMember,
  sourceOrder: readonly LinkedFoodMemberSource[],
): number {
  const leftSource = sourceOrder.indexOf(left.source);
  const rightSource = sourceOrder.indexOf(right.source);
  const leftRank = leftSource === -1 ? sourceOrder.length : leftSource;
  const rightRank = rightSource === -1 ? sourceOrder.length : rightSource;
  if (leftRank !== rightRank) {
    return leftRank - rightRank;
  }
  if (left.source === 'USDA_FDC' && right.source === 'USDA_FDC') {
    const dataset =
      usdaDatasetRank(left.sourceDataset) -
      usdaDatasetRank(right.sourceDataset);
    if (dataset !== 0) {
      return dataset;
    }
  }
  return left.foodId.localeCompare(right.foodId);
}

export function sortLinkedFoodMembers(
  members: readonly CombineMember[],
  sourceOrder: readonly LinkedFoodMemberSource[],
): CombineMember[] {
  return [...members].sort((left, right) =>
    compareLinkedFoodMembers(left, right, sourceOrder),
  );
}

export function normalizePortionDescription(description: string): string {
  return description.trim().toLowerCase().replace(/\s+/g, ' ');
}

function isVolumePortion(portion: CombineMemberPortion): boolean {
  return portion.volumeAmount !== null && portion.volumeUnit !== null;
}

/**
 * Copy each nutrient from the highest-priority member that has that row.
 * Zero is a value. An absent row falls through. Distinct codes stay distinct.
 */
export function combineLinkedFoodNutrients(
  members: readonly CombineMember[],
): CombinedNutrient[] {
  const combined = new Map<string, CombinedNutrient>();
  for (const member of members) {
    for (const nutrient of member.nutrients) {
      if (combined.has(nutrient.nutrientId)) {
        continue;
      }
      combined.set(nutrient.nutrientId, {
        nutrientId: nutrient.nutrientId,
        amountPer100g: nutrient.amountPer100g,
        suppliedSource: member.source,
        suppliedFoodId: member.foodId,
      });
    }
  }
  return [...combined.values()];
}

/**
 * Keep every portion from the highest-priority member. Later members add a
 * portion only when its normalized description is new. Volume portions come
 * only from the highest-priority member that has any volume portion.
 */
export function combineLinkedFoodPortions(
  members: readonly CombineMember[],
): CombinedPortion[] {
  const combined: CombinedPortion[] = [];
  const seen = new Set<string>();
  let volumeTaken = false;
  for (const [index, member] of members.entries()) {
    const memberHasVolume = member.portions.some(isVolumePortion);
    for (const portion of member.portions) {
      if (isVolumePortion(portion) && volumeTaken) {
        continue;
      }
      const key = normalizePortionDescription(portion.description);
      if (index > 0 && seen.has(key)) {
        continue;
      }
      seen.add(key);
      combined.push({
        position: combined.length,
        description: portion.description,
        gramWeight: portion.gramWeight,
        volumeAmount: portion.volumeAmount,
        volumeUnit: portion.volumeUnit,
        suppliedSource: member.source,
        suppliedFoodId: member.foodId,
      });
    }
    if (memberHasVolume) {
      volumeTaken = true;
    }
  }
  return combined;
}

export function combineLinkedFoodProfile(
  members: readonly CombineMember[],
  sourceOrder: readonly LinkedFoodMemberSource[],
  withdrawn: readonly FoodSource[] | readonly LinkedFoodMemberSource[],
): CombinedLinkedFood | null {
  const available = sortLinkedFoodMembers(
    members.filter((member) => !withdrawn.includes(member.source)),
    sourceOrder,
  );
  const primary = available[0];
  if (primary === undefined) {
    return null;
  }
  return {
    name: primary.name,
    description: primary.description,
    category: primary.category,
    nutrients: combineLinkedFoodNutrients(available),
    portions: combineLinkedFoodPortions(available),
  };
}
