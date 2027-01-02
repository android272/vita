import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ReferenceSourceRegistry } from './reference-source-registry.js';
import type { ReferenceSourceAdapter } from './reference-source-adapter.js';
import {
  referenceImportRunLockKeys,
  referenceStagingLockKeys,
} from './reference-import-lock.js';
import {
  formatReferenceProgressCounters,
  importPhaseProgress,
  importPhaseProgressWithCounters,
} from './reference-import-progress.js';

const here = dirname(fileURLToPath(import.meta.url));

describe('reference import core', () => {
  it('registers adapters by import source and rejects duplicates', () => {
    const registry = new ReferenceSourceRegistry();
    registry.register(stubAdapter('SRC_A', 'Source A'));
    expect(registry.get('SRC_A').displayName).toBe('Source A');
    expect(() => registry.register(stubAdapter('SRC_A', 'Source A'))).toThrow(
      /already registered/,
    );
    registry.register(stubAdapter('SRC_B', 'Source B'));
    expect(registry.get('SRC_B').displayName).toBe('Source B');
  });

  it('keeps the existing staging lock namespace and a separate run lock', () => {
    expect(
      referenceStagingLockKeys('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee')[1],
    ).toBe(198);
    expect(referenceImportRunLockKeys()).toEqual([199, 1]);
  });

  it('uses generic progress labels', () => {
    expect(importPhaseProgress('read').stageLabel).toBe('Reading source files');
    expect(importPhaseProgress('stage').stageLabel).toBe('Staging dataset');
    expect(importPhaseProgress('translate').stageLabel).toBe(
      'Importing records',
    );
    expect(importPhaseProgress('purge').stageLabel).toBe('Cleaning up staging');
  });

  it('does not move progress backward within a run', () => {
    const first = importPhaseProgressWithCounters(
      'stage',
      { processedBytes: 50, totalBytes: 100 },
      55,
    );
    const second = importPhaseProgressWithCounters(
      'stage',
      { processedBytes: 10, totalBytes: 100 },
      first.progressPercent,
    );
    expect(second.progressPercent).toBeGreaterThanOrEqual(
      first.progressPercent,
    );
    expect(
      formatReferenceProgressCounters({
        processedRows: 12,
        processedBytes: 40,
        totalBytes: 80,
      }),
    ).toBe('12 rows, 40 of 80 bytes');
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
    expect(combined).not.toMatch(/nutrition\//);
  });
});

function stubAdapter(
  sourceCode: string,
  displayName: string,
): ReferenceSourceAdapter {
  return {
    sourceCode,
    displayName,
    domain: 'nutrition',
    entityTypes: ['foods'],
    transformationVersion: 'test',
    sourceDescriptor: {
      code: sourceCode,
      domain: 'nutrition',
      displayName,
      attributionText: displayName,
      redistributionPolicy: 'unknown',
      defaultPriority: 1,
    },
  } as unknown as ReferenceSourceAdapter;
}
