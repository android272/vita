import { describe, expect, it } from 'vitest';
import { parseNutritionImportCli } from './nutrition-import-cli.js';

describe('nutrition import CLI', () => {
  it('parses a sourced import and leaves branded and staging off by default', () => {
    expect(
      parseNutritionImportCli([
        'import',
        '--source',
        'USDA_FDC',
        '--path',
        '/data/fdc',
        '--dataset-version',
        'FoodData Central December 2025',
      ]),
    ).toEqual({
      command: 'import',
      source: 'USDA_FDC',
      path: '/data/fdc',
      datasetVersion: 'FoodData Central December 2025',
      includeBranded: false,
      keepStaging: false,
      encoding: null,
    });
  });

  it('parses a CNF import with a lowercase source and an encoding', () => {
    expect(
      parseNutritionImportCli([
        'import',
        '--source',
        'cnf',
        '--path',
        '/data/cnf.zip',
        '--dataset-version',
        'Canadian Nutrient File 2026',
        '--encoding',
        'windows-1252',
        '--keep-staging',
      ]),
    ).toEqual({
      command: 'import',
      source: 'CNF',
      path: '/data/cnf.zip',
      datasetVersion: 'Canadian Nutrient File 2026',
      includeBranded: false,
      keepStaging: true,
      encoding: 'windows-1252',
    });
  });

  it('prunes one source or every registered source', () => {
    expect(parseNutritionImportCli(['prune'])).toEqual({
      command: 'prune',
      source: null,
      importId: null,
    });
    expect(parseNutritionImportCli(['prune', '--source', 'USDA_FDC'])).toEqual({
      command: 'prune',
      source: 'USDA_FDC',
      importId: null,
    });
  });

  it('parses a resume command', () => {
    expect(
      parseNutritionImportCli([
        'resume',
        '--import',
        '11111111-1111-4111-8111-111111111111',
        '--path',
        '/data/fdc',
      ]),
    ).toEqual({
      command: 'resume',
      source: null,
      path: '/data/fdc',
      importId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('parses a stored report command', () => {
    expect(
      parseNutritionImportCli([
        'report',
        '--import',
        '11111111-1111-4111-8111-111111111111',
      ]),
    ).toEqual({
      command: 'report',
      importId: '11111111-1111-4111-8111-111111111111',
    });
  });

  it('rejects a missing source and an unknown source', () => {
    expect(() =>
      parseNutritionImportCli([
        'import',
        '--path',
        '/data',
        '--dataset-version',
        'v',
      ]),
    ).toThrow(/requires --source/);
    expect(() =>
      parseNutritionImportCli([
        'import',
        '--source',
        'UNKNOWN',
        '--path',
        '/data',
        '--dataset-version',
        'v',
      ]),
    ).toThrow(/not supported/);
  });
});
