import {
  PANTRY_DOMAINS,
  PANTRY_FOOD_DOMAIN,
  isPantryDomain,
  type PantryDomain,
} from '@vita/types';
import { PantryInputError } from './pantry.error.js';
import type { PantryCategoryQuery } from './pantry.js';

const ALIASES: Readonly<Record<string, PantryDomain>> = {
  food: 'food',
  edible: 'food',
  apothecary: 'apothecary',
  cleaning: 'cleaning',
  brewing: 'brewing',
  supplement: 'supplement',
  supplements: 'supplement',
};

const MAX_CATEGORIES = PANTRY_DOMAINS.length;

export function defaultPantryCategories(): PantryDomain[] {
  return [PANTRY_FOOD_DOMAIN];
}

/** Stores `edible` as `food`. Rejects an empty list and unknown domains. */
export function normalizePantryCategories(
  values: readonly string[],
): PantryDomain[] {
  if (values.length === 0) {
    throw new PantryInputError('Categories must include at least one domain.');
  }
  if (values.length > MAX_CATEGORIES) {
    throw new PantryInputError(
      `A pantry item can have at most ${MAX_CATEGORIES} categories.`,
    );
  }
  const categories: PantryDomain[] = [];
  const seen = new Set<PantryDomain>();
  for (const value of values) {
    const domain = categoryAlias(value);
    if (domain === null) {
      throw new PantryInputError(
        `Category "${preview(value)}" is not a pantry domain. Use food, edible, apothecary, cleaning, brewing, or supplement.`,
      );
    }
    if (seen.has(domain)) {
      throw new PantryInputError(`Category "${domain}" is duplicated.`);
    }
    seen.add(domain);
    categories.push(domain);
  }
  return categories;
}

/**
 * Omitted, `food`, and `edible` keep the kitchen default.
 * `all` includes every domain. A comma-separated list matches any of them.
 */
export function parseCategoryQuery(value: string | null): PantryCategoryQuery {
  if (value === null) {
    return { kind: 'domains', domains: defaultPantryCategories() };
  }
  const trimmed = value.trim().toLowerCase();
  if (
    trimmed === '' ||
    trimmed === PANTRY_FOOD_DOMAIN ||
    trimmed === 'edible'
  ) {
    return { kind: 'domains', domains: defaultPantryCategories() };
  }
  if (trimmed === 'all') {
    return { kind: 'all' };
  }
  const parts = trimmed
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return {
    kind: 'domains',
    domains: normalizePantryCategories(parts),
  };
}

export function itemMatchesCategory(
  categories: readonly PantryDomain[],
  query: PantryCategoryQuery,
): boolean {
  if (query.kind === 'all') {
    return true;
  }
  return categories.some((category) => query.domains.includes(category));
}

export function unionCategories(
  groups: readonly (readonly PantryDomain[])[],
): PantryDomain[] {
  const present = new Set<PantryDomain>();
  for (const categories of groups) {
    for (const category of categories) {
      if (isPantryDomain(category)) {
        present.add(category);
      }
    }
  }
  return PANTRY_DOMAINS.filter((domain) => present.has(domain));
}

function categoryAlias(value: string): PantryDomain | null {
  const key = value.trim().toLowerCase();
  return ALIASES[key] ?? null;
}

function preview(value: string): string {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (trimmed.length <= 40) {
    return trimmed;
  }
  return `${trimmed.slice(0, 40)}…`;
}
