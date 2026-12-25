import { describe, expect, it } from 'vitest';
import { InvalidModuleManifestError } from './module-errors.js';
import { parseModuleId, parseModuleManifest } from './module-manifest.js';
import { RequireModule } from './require-module.js';

const source = 'test-manifest';

describe('parseModuleManifest', () => {
  it('parses a manifest and keeps permissions optional', () => {
    expect(
      parseModuleManifest(
        {
          id: 'sample',
          name: 'Sample',
          description: 'Reference module.',
          version: '0.0.0',
        },
        source,
      ),
    ).toEqual({
      id: 'sample',
      name: 'Sample',
      description: 'Reference module.',
      version: '0.0.0',
      platformVersion: '1',
      icon: 'box',
      defaultEnabled: false,
      categories: [],
      aliases: [],
      permissions: [],
      defaultSensitivity: 'STANDARD',
      mandatorySensitivity: 'STANDARD',
      capabilities: [],
      accessProfiles: [],
      routes: [],
      commands: [],
      widgets: [],
      searchProviders: [],
      settings: [],
      events: { publishes: [], subscribes: [] },
      notifications: { events: [] },
    });
  });

  it('parses a permissions list', () => {
    expect(
      parseModuleManifest(
        {
          id: 'food-log',
          name: 'Food log',
          description: 'Record meals.',
          version: '0.1.0',
          permissions: ['food_log:read', 'camera'],
        },
        source,
      ).permissions,
    ).toEqual(['food_log:read', 'camera']);
  });

  it('rejects an unknown field', () => {
    expect(() =>
      parseModuleManifest(
        {
          id: 'sample',
          name: 'Sample',
          description: 'Reference module.',
          version: '0.0.0',
          enabled: true,
        },
        source,
      ),
    ).toThrow(InvalidModuleManifestError);
  });

  it('rejects an unsupported platformVersion with a startup error', () => {
    expect(() =>
      parseModuleManifest(
        {
          id: 'sample',
          name: 'Sample',
          description: 'Reference module.',
          version: '0.0.0',
          platformVersion: '2',
        },
        source,
      ),
    ).toThrow(
      /Invalid module manifest test-manifest: platformVersion "2" is not supported/,
    );
  });

  it('rejects a duplicate permission', () => {
    expect(() =>
      parseModuleManifest(
        {
          id: 'sample',
          name: 'Sample',
          description: 'Reference module.',
          version: '0.0.0',
          permissions: ['sample:read', 'sample:read'],
        },
        source,
      ),
    ).toThrow(/listed more than once/);
  });

  it('rejects a version that is not major.minor.patch', () => {
    expect(() =>
      parseModuleManifest(
        {
          id: 'sample',
          name: 'Sample',
          description: 'Reference module.',
          version: '1',
        },
        source,
      ),
    ).toThrow(/major\.minor\.patch/);
  });
});

describe('parseModuleId', () => {
  it('accepts kebab-case ids', () => {
    expect(parseModuleId('meal-planning')).toBe('meal-planning');
  });

  it('rejects ids that are not kebab-case', () => {
    expect(() => parseModuleId('MealPlanning')).toThrow(/lowercase kebab-case/);
  });
});

describe('RequireModule', () => {
  it('rejects an id that is not kebab-case', () => {
    expect(() => RequireModule('Sample')).toThrow(/lowercase kebab-case/);
  });
});
