import { describe, expect, it } from 'vitest';
import type { ApiFetch } from './api-client.js';
import { ApiClientError, createApiClient } from './api-client.js';

const recipeId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function recipeBody() {
  return {
    id: recipeId,
    householdId: 'home',
    moduleId: 'recipes',
    title: 'Chili',
    description: null,
    prepMinutes: 15,
    cookMinutes: 30,
    servings: '4',
    sourceUrl: null,
    unitSystem: null,
    tags: ['spicy'],
    photo: {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      mimeType: 'image/jpeg',
      byteSize: 12,
      status: 'READY',
      hasThumbnail: true,
      contentUrl: '/files/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/content',
      thumbnailUrl: '/files/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/thumbnail',
    },
    ingredients: [],
    steps: [],
    createdById: null,
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
  };
}

describe('recipe API client', () => {
  it('sends search text, tag, and max total time, and absolutizes photo URLs', async () => {
    const calls: string[] = [];
    const fetchImpl: ApiFetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes('/nutrition')) {
        return jsonResponse({
          recipeId,
          storedServings: '4',
          servings: '8',
          servingsSource: 'query',
          status: 'partial',
          perRecipe: [],
          perServing: [],
          ingredients: [],
          issues: [
            {
              code: 'MISSING_FOOD',
              message:
                'Ingredient "Honey" has no Food link, so it was not calculated.',
              ingredientId: 'honey',
              ingredientName: 'Honey',
              foodId: null,
              nutrientCode: null,
            },
          ],
        });
      }
      if (url.includes('?')) {
        return jsonResponse({ recipes: [recipeBody()] });
      }
      return jsonResponse(recipeBody());
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });

    const page = await client.searchRecipes({
      q: 'chili',
      tag: 'spicy',
      maxTotalMinutes: 45,
    });
    expect(calls[0]).toBe(
      'http://127.0.0.1:3001/recipes?q=chili&tag=spicy&maxTotalMinutes=45',
    );
    expect(page.recipes[0]?.photo?.thumbnailUrl).toBe(
      'http://127.0.0.1:3001/files/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/thumbnail',
    );
    expect(page.recipes[0]?.photo?.contentUrl).toBe(
      'http://127.0.0.1:3001/files/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb/content',
    );

    const loaded = await client.getRecipeNutrition(recipeId, { servings: '8' });
    expect(calls[1]).toBe(
      `http://127.0.0.1:3001/recipes/${recipeId}/nutrition?servings=8`,
    );
    expect(loaded.status).toBe('partial');
    expect(loaded.issues[0]?.ingredientName).toBe('Honey');

    const error = await client
      .searchRecipes({ maxTotalMinutes: 1.5 })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiClientError);
    expect(calls).toHaveLength(2);
  });
});
