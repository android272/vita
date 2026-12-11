import { describe, expect, it } from 'vitest';
import {
  VITA_SERVICE_NAME,
  type ModuleManifest,
  type ModuleSummary,
} from './index.js';

describe('VITA_SERVICE_NAME', () => {
  it('names the Vita service', () => {
    expect(VITA_SERVICE_NAME).toBe('vita');
  });
});

describe('ModuleManifest', () => {
  it('describes a module without requiring permissions', () => {
    const manifest: ModuleManifest = {
      id: 'sample',
      name: 'Sample',
      description: 'Reference module.',
      version: '0.0.0',
    };

    expect(manifest.id).toBe('sample');
    expect(manifest.permissions).toBeUndefined();
  });

  it('records declared permissions without enforcing them', () => {
    const manifest: ModuleManifest = {
      id: 'food-log',
      name: 'Food log',
      description: 'Record meals.',
      version: '0.1.0',
      permissions: ['food_log:read', 'food_log:write'],
    };

    expect(manifest.permissions).toEqual(['food_log:read', 'food_log:write']);
  });
});

describe('ModuleSummary', () => {
  it('includes the instance enabled flag and an empty permission list', () => {
    const summary: ModuleSummary = {
      id: 'sample',
      name: 'Sample',
      description: 'Reference module.',
      version: '0.0.0',
      permissions: [],
      enabled: false,
    };

    expect(summary.enabled).toBe(false);
    expect(summary.permissions).toEqual([]);
  });
});
