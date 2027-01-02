import { describe, expect, it } from 'vitest';
import { parseUsdaImportProgress } from '../jobs/reference-import-job.js';
import {
  acquirePhaseProgress,
  containsInternalUsdaDetail,
  downloadProgressPercent,
  importPhaseProgress,
  userFacingUsdaError,
} from './usda-progress.js';

describe('USDA progress mapping', () => {
  it('maps pipeline stages from 0 to 100 with clean labels', () => {
    expect(acquirePhaseProgress('queued')).toEqual({
      progressPercent: 0,
      stageLabel: 'Queued',
    });
    expect(acquirePhaseProgress('downloading', 5).progressPercent).toBe(5);
    expect(acquirePhaseProgress('downloading', 25)).toEqual({
      progressPercent: 25,
      stageLabel: 'Downloading archive',
    });
    expect(acquirePhaseProgress('extracting')).toEqual({
      progressPercent: 30,
      stageLabel: 'Extracting files',
    });
    expect(importPhaseProgress('read')).toEqual({
      progressPercent: 40,
      stageLabel: 'Reading source files',
    });
    expect(importPhaseProgress('stage')).toEqual({
      progressPercent: 55,
      stageLabel: 'Staging dataset',
    });
    expect(importPhaseProgress('translate')).toEqual({
      progressPercent: 75,
      stageLabel: 'Importing foods and nutrients',
    });
    expect(importPhaseProgress('purge')).toEqual({
      progressPercent: 90,
      stageLabel: 'Cleaning up staging',
    });
    expect(acquirePhaseProgress('completed')).toEqual({
      progressPercent: 100,
      stageLabel: 'Completed',
    });
  });

  it('maps download bytes into the 5 to 25 percent range', () => {
    expect(downloadProgressPercent(0, 100)).toBe(5);
    expect(downloadProgressPercent(50, 100)).toBe(15);
    expect(downloadProgressPercent(100, 100)).toBe(25);
    expect(downloadProgressPercent(10, null)).toBe(15);
  });

  it('strips temp paths and byte counts from user-facing errors', () => {
    expect(
      userFacingUsdaError(
        'USDA import of /tmp/vita-usda/extracted failed: translation failed',
      ),
    ).toBe('translation failed');
    expect(
      userFacingUsdaError(
        'Read 6 USDA files (38102369 bytes) from /tmp/vita-usda/extracted',
      ),
    ).toBe('USDA import failed.');
    expect(userFacingUsdaError('translation failed')).toBe(
      'translation failed',
    );
    expect(
      userFacingUsdaError(
        'No USDA food.csv was found in /tmp/vita-usda/vita-usda-C2uIo8/extracted. Point the importer at an extracted FoodData Central CSV directory.',
      ),
    ).toBe('The zip does not contain a USDA FoodData Central CSV dataset.');
    expect(
      userFacingUsdaError(
        'USDA import of /tmp/vita-usda/extracted failed:\nInvalid `prisma.usdaFoodNutrient.createMany()` invocation:\nTransaction API error: A query cannot be executed on an expired transaction.',
      ),
    ).toBe('USDA import timed out while writing the dataset.');
    expect(
      containsInternalUsdaDetail(
        'Read 6 USDA files (38102369 bytes) from /tmp/vita-usda/x',
      ),
    ).toBe(true);
  });

  it('parses stored job progress into clean stage fields', () => {
    const parsed = parseUsdaImportProgress({
      phase: 'importing',
      message:
        'Read 6 USDA files (38102369 bytes) from /tmp/vita-usda/extracted',
      datasetId: 'sr_legacy',
      datasetIndex: 1,
      datasetCount: 1,
      importId: null,
      progressPercent: 40,
      stageLabel: 'Reading source files',
    });
    expect(parsed).toMatchObject({
      phase: 'importing',
      progressPercent: 40,
      stageLabel: 'Reading source files',
      message: 'Reading source files',
    });
    expect(JSON.stringify(parsed)).not.toContain('/tmp/');
    expect(JSON.stringify(parsed)).not.toContain('bytes');
  });
});
