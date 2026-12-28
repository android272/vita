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
    ingredientHeadings: [],
    stepHeadings: [],
    extraTimes: [],
    createdById: null,
    lastCookedAt: null,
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
    expect(page.recipes[0]?.lastCookedAt).toBeNull();
    expect(page.recipes[0]?.extraTimes).toEqual([]);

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

  it('creates, updates, uploads a photo, removes it, and deletes', async () => {
    const calls: {
      url: string;
      method: string;
      body: BodyInit | null | undefined;
      contentType: string | null;
    }[] = [];
    const fetchImpl: ApiFetch = async (input, init) => {
      const headers = new Headers(init?.headers);
      calls.push({
        url: String(input),
        method: init?.method ?? 'GET',
        body: init?.body ?? null,
        contentType: headers.get('content-type'),
      });
      if (init?.method === 'DELETE' && !String(input).endsWith('/photo')) {
        return new Response(null, { status: 204 });
      }
      return jsonResponse(recipeBody(), init?.method === 'POST' ? 201 : 200);
    };
    const client = createApiClient({
      baseUrl: 'http://127.0.0.1:3001',
      fetch: fetchImpl,
    });
    const input = {
      title: 'Chili',
      description: null,
      prepMinutes: 15,
      cookMinutes: null,
      servings: '4',
      sourceUrl: null,
      unitSystem: null,
      tags: ['spicy'],
      ingredients: [
        {
          quantity: '1.5',
          unit: 'cup',
          foodId: null,
          name: 'beans',
          note: null,
        },
      ],
      steps: [{ text: 'Simmer.' }],
    };

    const created = await client.createRecipe(input);
    expect(created.title).toBe('Chili');
    expect(calls[0]).toMatchObject({
      url: 'http://127.0.0.1:3001/recipes',
      method: 'POST',
      contentType: 'application/json',
    });
    expect(calls[0]?.body).toBe(JSON.stringify(input));

    await client.updateRecipe(recipeId, { ...input, title: 'Sunday chili' });
    expect(calls[1]?.method).toBe('PATCH');
    expect(calls[1]?.url).toBe(`http://127.0.0.1:3001/recipes/${recipeId}`);

    const file = new Blob([Uint8Array.from([1, 2, 3])], {
      type: 'image/jpeg',
    });
    await client.attachRecipePhoto(recipeId, file);
    expect(calls[2]?.method).toBe('POST');
    expect(calls[2]?.url).toBe(
      `http://127.0.0.1:3001/recipes/${recipeId}/photo`,
    );
    expect(calls[2]?.contentType).toBeNull();
    expect(calls[2]?.body).toBeInstanceOf(FormData);
    expect((calls[2]?.body as FormData).get('file')).toBeInstanceOf(Blob);

    await client.removeRecipePhoto(recipeId);
    expect(calls[3]?.method).toBe('DELETE');
    expect(calls[3]?.url).toBe(
      `http://127.0.0.1:3001/recipes/${recipeId}/photo`,
    );

    await client.deleteRecipe(recipeId);
    expect(calls[4]).toMatchObject({
      method: 'DELETE',
      url: `http://127.0.0.1:3001/recipes/${recipeId}`,
    });
  });
});
