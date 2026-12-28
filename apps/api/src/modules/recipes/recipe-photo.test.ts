import type { FileAssetRecord } from '@vita/types';
import { describe, expect, it } from 'vitest';
import type { FoodService } from '../../catalog/food.service.js';
import { FileAssetNotFoundError } from '../../files/file-asset.repository.js';
import type { FileAssetService } from '../../files/file-asset.service.js';
import {
  RecipeNotFoundError,
  RecipePhotoCleanupError,
  RecipePhotoMissingError,
  RecipePhotoNotFoundError,
} from './recipe.error.js';
import type { RecipeRecord, RecipeScope } from './recipe.js';
import type { RecipeRepository } from './recipe.repository.js';
import { RecipeService } from './recipe.service.js';

const scope: RecipeScope = { householdId: 'home', moduleId: 'recipes' };

describe('RecipeService photos', () => {
  it('uploads a household photo and does not delete when there was none', async () => {
    const store = photoStore(recipe({ photoFileAssetId: null }));
    const files = fileDouble();
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    const updated = await service.attachPhoto(scope, 'recipe-1', 'user', {
      bytes: Buffer.from('png'),
      declaredMime: 'image/png',
    });

    expect(updated.photoFileAssetId).toBe('asset-new');
    expect(files.uploads).toEqual([
      {
        personal: false,
        declaredMime: 'image/png',
        householdId: 'home',
        userId: 'user',
      },
    ]);
    expect(files.deleted).toEqual([]);
    expect(store.photos).toEqual(['asset-new']);
  });

  it('replaces a photo and deletes the previous asset', async () => {
    const store = photoStore(recipe({ photoFileAssetId: 'asset-old' }));
    const files = fileDouble();
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    const updated = await service.attachPhoto(scope, 'recipe-1', ' user ', {
      bytes: Buffer.from('png'),
      declaredMime: null,
    });

    expect(updated.photoFileAssetId).toBe('asset-new');
    expect(files.deleted).toEqual(['asset-old']);
    expect(files.uploads[0]?.userId).toBe('user');
  });

  it('discards the new upload when the recipe cannot be updated', async () => {
    const store = photoStore(recipe({ photoFileAssetId: null }));
    store.failSet = true;
    const files = fileDouble();
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    await expect(
      service.attachPhoto(scope, 'recipe-1', 'user', {
        bytes: Buffer.from('png'),
        declaredMime: 'image/png',
      }),
    ).rejects.toThrow('setPhoto failed');
    expect(files.deleted).toEqual(['asset-new']);
    expect(store.photos).toEqual([]);
  });

  it('removes the photo and deletes its asset', async () => {
    const store = photoStore(recipe({ photoFileAssetId: 'asset-old' }));
    const files = fileDouble();
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    const updated = await service.removePhoto(scope, 'recipe-1', 'user');

    expect(updated.photoFileAssetId).toBeNull();
    expect(files.deleted).toEqual(['asset-old']);
    const again = service.removePhoto(scope, 'recipe-1', 'user');
    await expect(again).rejects.toBeInstanceOf(RecipePhotoNotFoundError);
  });

  it('does not delete another book or household recipe', async () => {
    const store = photoStore(recipe({ photoFileAssetId: 'asset-old' }));
    const files = fileDouble();
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    await expect(
      service.removePhoto(
        { householdId: 'other', moduleId: 'recipes' },
        'recipe-1',
        'user',
      ),
    ).rejects.toBeInstanceOf(RecipeNotFoundError);
    await expect(
      service.attachPhoto(
        { householdId: 'home', moduleId: 'apothecary' },
        'recipe-1',
        'user',
        { bytes: Buffer.from('png'), declaredMime: null },
      ),
    ).rejects.toBeInstanceOf(RecipeNotFoundError);
    expect(files.uploads).toEqual([]);
    expect(files.deleted).toEqual([]);
    expect(store.current.photoFileAssetId).toBe('asset-old');
  });

  it('deletes the photo before deleting the recipe', async () => {
    const store = photoStore(recipe({ photoFileAssetId: 'asset-old' }));
    const files = fileDouble();
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    await service.remove(scope, 'recipe-1', 'user');

    expect(files.deleted).toEqual(['asset-old']);
    expect(store.removed).toBe(true);
  });

  it('leaves the recipe in place when photo cleanup fails', async () => {
    const store = photoStore(recipe({ photoFileAssetId: 'asset-old' }));
    const files = fileDouble();
    files.failDelete = true;
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    await expect(
      service.remove(scope, 'recipe-1', 'user'),
    ).rejects.toBeInstanceOf(RecipePhotoCleanupError);
    expect(store.removed).toBe(false);
  });

  it('treats an already-deleted previous asset as cleaned up', async () => {
    const store = photoStore(recipe({ photoFileAssetId: 'asset-old' }));
    const files = fileDouble();
    files.missing.add('asset-old');
    const service = new RecipeService(store.repo, unusedFoods(), files.service);

    const updated = await service.attachPhoto(scope, 'recipe-1', 'user', {
      bytes: Buffer.from('png'),
      declaredMime: 'image/png',
    });

    expect(updated.photoFileAssetId).toBe('asset-new');
    expect(files.deleted).toEqual(['asset-old']);
  });

  it('exposes content and thumbnail URLs and reports a dangling photo', async () => {
    const files = fileDouble();
    const service = new RecipeService(
      photoStore(recipe({ photoFileAssetId: 'asset-old' })).repo,
      unusedFoods(),
      files.service,
    );

    const photo = await service.readPhoto(
      { userId: 'user', householdId: 'home' },
      recipe({ photoFileAssetId: 'asset-old' }),
    );
    expect(photo).toEqual({
      id: 'asset-old',
      mimeType: 'image/png',
      byteSize: 3,
      status: 'READY',
      hasThumbnail: true,
      contentUrl: '/files/asset-old/content',
      thumbnailUrl: '/files/asset-old/thumbnail',
    });

    files.missing.add('asset-old');
    await expect(
      service.readPhoto(
        { userId: 'user', householdId: 'home' },
        recipe({ photoFileAssetId: 'asset-old' }),
      ),
    ).rejects.toBeInstanceOf(RecipePhotoMissingError);
  });
});

function recipe(overrides: { photoFileAssetId: string | null }): RecipeRecord {
  return {
    id: 'recipe-1',
    householdId: 'home',
    moduleId: 'recipes',
    title: 'Loaf',
    description: null,
    prepMinutes: null,
    cookMinutes: null,
    servings: '4',
    sourceUrl: null,
    unitSystem: null,
    tags: [],
    photoFileAssetId: overrides.photoFileAssetId,
    ingredients: [],
    steps: [],
    ingredientHeadings: [],
    stepHeadings: [],
    extraTimes: [],
    createdById: 'user',
    ownershipScope: 'HOUSEHOLD',
    visibility: 'HOUSEHOLD',
    privacyControllerUserId: 'user',
    sensitivity: 'STANDARD',
    lastCookedAt: null,
    createdAt: new Date('2026-12-21T00:00:00.000Z'),
    updatedAt: new Date('2026-12-21T00:00:00.000Z'),
  };
}

function photoStore(initial: RecipeRecord): {
  repo: RecipeRepository;
  current: RecipeRecord;
  photos: string[];
  removed: boolean;
  failSet: boolean;
} {
  const state: {
    repo: RecipeRepository;
    current: RecipeRecord;
    photos: string[];
    removed: boolean;
    failSet: boolean;
  } = {
    current: initial,
    photos: [],
    removed: false,
    failSet: false,
    repo: {} as RecipeRepository,
  };
  state.repo = {
    find(next: RecipeScope, id: string) {
      if (
        state.removed ||
        id !== state.current.id ||
        next.householdId !== state.current.householdId ||
        next.moduleId !== state.current.moduleId
      ) {
        return Promise.resolve(null);
      }
      return Promise.resolve(state.current);
    },
    setPhoto(_next: RecipeScope, id: string, photoFileAssetId: string | null) {
      if (state.failSet) {
        return Promise.reject(new Error('setPhoto failed'));
      }
      if (id !== state.current.id) {
        return Promise.resolve(null);
      }
      state.current = { ...state.current, photoFileAssetId };
      if (photoFileAssetId !== null) {
        state.photos.push(photoFileAssetId);
      }
      return Promise.resolve(state.current);
    },
    remove() {
      state.removed = true;
      return Promise.resolve(true);
    },
    findActiveSubRecipeParents() {
      return Promise.resolve([]);
    },
    listSubRecipeIds() {
      return Promise.resolve([]);
    },
  } as unknown as RecipeRepository;
  return state;
}

function fileDouble(): {
  service: FileAssetService;
  uploads: Array<{
    personal: boolean;
    declaredMime: string | null;
    householdId: string;
    userId: string;
  }>;
  deleted: string[];
  missing: Set<string>;
  failDelete: boolean;
} {
  const state: {
    service: FileAssetService;
    uploads: Array<{
      personal: boolean;
      declaredMime: string | null;
      householdId: string;
      userId: string;
    }>;
    deleted: string[];
    missing: Set<string>;
    failDelete: boolean;
  } = {
    uploads: [],
    deleted: [],
    missing: new Set<string>(),
    failDelete: false,
    service: {} as FileAssetService,
  };
  state.service = {
    upload(
      actor: { userId: string; householdId: string | null },
      _bytes: Buffer,
      options: { personal: boolean; declaredMime: string | null },
    ) {
      state.uploads.push({
        personal: options.personal,
        declaredMime: options.declaredMime,
        householdId: actor.householdId ?? '',
        userId: actor.userId,
      });
      return Promise.resolve(asset('asset-new'));
    },
    delete(_actor: unknown, id: string) {
      state.deleted.push(id);
      if (state.failDelete) {
        return Promise.reject(new Error('disk full'));
      }
      if (state.missing.has(id)) {
        return Promise.reject(new FileAssetNotFoundError());
      }
      state.missing.add(id);
      return Promise.resolve(asset(id));
    },
    get(_actor: unknown, id: string) {
      if (state.missing.has(id)) {
        return Promise.reject(new FileAssetNotFoundError());
      }
      return Promise.resolve(asset(id));
    },
  } as unknown as FileAssetService;
  return state;
}

function asset(id: string): FileAssetRecord {
  return {
    id,
    householdId: 'home',
    userId: null,
    mimeType: 'image/png',
    byteSize: 3,
    checksum: 'abc',
    status: 'READY',
    hasThumbnail: true,
    createdById: 'user',
    createdAt: '2026-12-21T00:00:00.000Z',
    updatedAt: '2026-12-21T00:00:00.000Z',
  };
}

function unusedFoods(): FoodService {
  return {
    get() {
      return Promise.reject(new Error('food lookup was not expected'));
    },
  } as unknown as FoodService;
}
