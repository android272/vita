import type { FoodSource } from '@vita/types';

/**
 * Tie-break when two foods have the same text score.
 * Smaller numbers sort first. USER and VITA outrank imported reference
 * rows such as USDA_FDC, CNF, and OPEN_FOOD_FACTS. Change a number to
 * retune. Search SQL reads these values, and `compareFoodSearchHits`
 * uses the same order.
 */
export const FOOD_SOURCE_SEARCH_RANK = {
  USER: 0,
  VITA: 0,
  USDA_FDC: 1,
  CNF: 1,
  OPEN_FOOD_FACTS: 1,
} as const satisfies Record<FoodSource, number>;

/** Sorts after every known source. The catalog enum has no other values. */
export const FOOD_SEARCH_UNKNOWN_SOURCE_RANK = 100;

/**
 * Text score weights. Higher scores sort first.
 * Source rank is not part of the score, so a better text match still
 * wins. Search SQL multiplies by these values.
 */
export const FOOD_SEARCH_WEIGHT = {
  exactName: 10,
  namePrefix: 3,
  fullText: 1,
  wordSimilarity: 2,
} as const;

/**
 * `pg_trgm.word_similarity_threshold` for the `<%` operator.
 * The text form is what `set_config` stores.
 * 0.5 keeps one-character typos such as "chikn" and drops short-word
 * lookalikes such as "milk" and "silk".
 */
export const FOOD_SEARCH_WORD_SIMILARITY_THRESHOLD = 0.5;
export const FOOD_SEARCH_WORD_SIMILARITY_THRESHOLD_TEXT = '0.5';

/**
 * Queries shorter than this skip trigram matching.
 * Full-text and prefix search cover short words. Trigram on those
 * words also matches lookalikes such as "oat" and "goat".
 */
export const FOOD_SEARCH_TRIGRAM_MIN_LENGTH = 5;

/**
 * PostgreSQL text search config for the reference_entity_search_vector
 * trigger and for `to_tsquery`. `simple` keeps prefix tokens predictable.
 */
export const FOOD_SEARCH_TEXT_CONFIG = 'simple';

export const FOOD_NAME_TRGM_INDEX = 'ReferenceEntity_canonicalName_trgm_idx';
export const FOOD_SEARCH_VECTOR_INDEX = 'ReferenceEntity_searchVector_idx';

export function foodSourceSearchRank(source: FoodSource): number {
  return FOOD_SOURCE_SEARCH_RANK[source];
}

export interface FoodSearchOrdering {
  id: string;
  name: string;
  source: FoodSource;
  score: number;
}

/**
 * Sort order for food search: higher text score, then custom and Vita
 * foods before imported foods, then name, then id.
 */
export function compareFoodSearchHits(
  left: FoodSearchOrdering,
  right: FoodSearchOrdering,
): number {
  if (left.score !== right.score) {
    return right.score - left.score;
  }
  const sourceRank =
    foodSourceSearchRank(left.source) - foodSourceSearchRank(right.source);
  if (sourceRank !== 0) {
    return sourceRank;
  }
  const name = left.name.localeCompare(right.name);
  if (name !== 0) {
    return name;
  }
  return left.id.localeCompare(right.id);
}
