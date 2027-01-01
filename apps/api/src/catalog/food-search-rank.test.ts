import { describe, expect, it } from 'vitest';
import {
  FOOD_SEARCH_UNKNOWN_SOURCE_RANK,
  FOOD_SOURCE_SEARCH_RANK,
  compareFoodSearchHits,
  foodSourceSearchRank,
  type FoodSearchOrdering,
} from './food-search-rank.js';

function hit(
  source: FoodSearchOrdering['source'],
  score: number,
  name = 'Garlic',
  id: string = source,
): FoodSearchOrdering {
  return { id, name, source, score };
}

describe('food search rank', () => {
  it('ranks custom and Vita foods ahead of imported foods', () => {
    expect(foodSourceSearchRank('USER')).toBe(FOOD_SOURCE_SEARCH_RANK.USER);
    expect(foodSourceSearchRank('VITA')).toBe(foodSourceSearchRank('USER'));
    expect(foodSourceSearchRank('USDA_FDC')).toBeGreaterThan(
      foodSourceSearchRank('USER'),
    );
    expect(foodSourceSearchRank('CNF')).toBe(foodSourceSearchRank('USDA_FDC'));
    expect(foodSourceSearchRank('OPEN_FOOD_FACTS')).toBe(
      foodSourceSearchRank('USDA_FDC'),
    );
    expect(FOOD_SEARCH_UNKNOWN_SOURCE_RANK).toBeGreaterThan(
      foodSourceSearchRank('USDA_FDC'),
    );
  });

  it('sorts equal text matches by source, then name, then id', () => {
    const hits = [
      hit('USDA_FDC', 4, 'Garlic', 'c'),
      hit('USER', 4, 'Garlic', 'b'),
      hit('VITA', 4, 'Garlic', 'a'),
      hit('USER', 4, 'Apple', 'd'),
    ];
    const sorted = [...hits].sort(compareFoodSearchHits);
    // USER and VITA share a rank, so name then id decides.
    // Apple sorts before Garlic. The two Garlic rows sort by id.
    expect(sorted.map((row) => row.id)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('lets a stronger text match outrank a custom food', () => {
    const sorted = [
      hit('USER', 3, 'Garlic powder', 'custom'),
      hit('USDA_FDC', 12, 'Garlic', 'import'),
    ].sort(compareFoodSearchHits);
    expect(sorted.map((row) => row.id)).toEqual(['import', 'custom']);
  });
});
