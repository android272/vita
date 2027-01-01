import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { NutritionSourceRegistry } from './nutrition-source-registry.js';
import { UsdaSourceAdapter } from '../usda-source.adapter.js';
import {
  nutritionImportRunLockKeys,
  nutritionStagingLockKeys,
} from './nutrition-import-lock.js';
import { importPhaseProgress } from './nutrition-import-progress.js';

const here = dirname(fileURLToPath(import.meta.url));

describe('nutrition import core', () => {
  it('registers adapters by import source and rejects duplicates', () => {
    const registry = new NutritionSourceRegistry();
    registry.register(new UsdaSourceAdapter());
    expect(registry.get('USDA_FDC').displayName).toBe('USDA');
    expect(() => registry.register(new UsdaSourceAdapter())).toThrow(
      /already registered/,
    );
    expect(() => registry.get('CNF')).toThrow(/no adapter/);
  });

  it('keeps the existing staging lock namespace and a separate run lock', () => {
    expect(
      nutritionStagingLockKeys('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')[1],
    ).toBe(198);
    expect(nutritionImportRunLockKeys()).toEqual([199, 1]);
  });

  it('uses generic progress labels', () => {
    expect(importPhaseProgress('read').stageLabel).toBe('Reading source files');
    expect(importPhaseProgress('stage').stageLabel).toBe('Staging dataset');
    expect(importPhaseProgress('translate').stageLabel).toBe(
      'Importing foods and nutrients',
    );
    expect(importPhaseProgress('purge').stageLabel).toBe('Cleaning up staging');
  });

  it('does not import USDA-specific files from the shared core', () => {
    const files = readdirSync(here).filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
    );
    const combined = files
      .map((name) => readFileSync(join(here, name), 'utf8'))
      .join('\n');
    expect(combined).not.toMatch(/usda-/);
    expect(combined).not.toMatch(/USDA_FDC/);
  });
});
