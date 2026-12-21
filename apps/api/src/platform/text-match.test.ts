import { describe, expect, it } from 'vitest';
import { foldPhrase, scoreText } from './text-match.js';

describe('scoreText', () => {
  it('folds plurals and matches aliases', () => {
    expect(foldPhrase('recipes')).toBe('recipe');
    expect(foldPhrase('groceries')).toBe('grocery');
    expect(scoreText('recipes', 'recipe')).toBeGreaterThan(0);
    expect(scoreText('groceries', 'grocery')).toBeGreaterThan(
      scoreText('groceries', 'pantry'),
    );
    expect(scoreText('milk', 'recipe')).toBe(0);
  });

  it('gives a typo a lower score than an exact title', () => {
    const exact = scoreText('tomato', 'tomato');
    const fuzzy = scoreText('tomatoe', 'tomato');
    expect(exact).toBeGreaterThan(fuzzy);
    expect(fuzzy).toBeGreaterThan(0);
  });
});
