import { describe, expect, it } from 'vitest';
import { recipeLikePattern, recipeSearchSql } from './recipe-search.js';

describe('recipe search SQL', () => {
  it('treats percent, underscore, and backslash as literal characters', () => {
    expect(recipeLikePattern('100%_a\\b')).toBe('%100\\%\\_a\\\\b%');
  });

  it('scopes the query by household and module id', () => {
    const sql = recipeSearchSql({
      householdId: 'home-1',
      moduleId: 'recipes',
      query: '100%',
      tag: 'Soup',
      maxTotalMinutes: 30,
    });

    expect(sql.strings.join(' ')).toContain('r."moduleId"');
    expect(sql.strings.join(' ')).toContain('ILIKE');
    expect(sql.strings.join(' ')).toContain('ESCAPE');
    expect(sql.values).toContain('home-1');
    expect(sql.values).toContain('recipes');
    expect(sql.values).toContain('%100\\%%');
    expect(sql.values).toContain('Soup');
    expect(sql.values).toContain(30);
    expect(sql.strings.join(' ')).toContain('RecipeExtraTime');
  });
});
