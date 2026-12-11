import { describe, expect, it } from 'vitest';
import { InvalidModuleUpdateError } from './module-errors.js';
import { parseEnabledUpdate } from './parse-enabled-update.js';

describe('parseEnabledUpdate', () => {
  it('reads an enabled boolean', () => {
    expect(parseEnabledUpdate({ enabled: false })).toBe(false);
    expect(parseEnabledUpdate({ enabled: true })).toBe(true);
  });

  it('rejects a missing body, extra fields, and a non-boolean flag', () => {
    expect(() => parseEnabledUpdate(undefined)).toThrow(
      InvalidModuleUpdateError,
    );
    expect(() => parseEnabledUpdate({ enabled: true, force: true })).toThrow(
      /must be \{ "enabled": true \} or \{ "enabled": false \}/,
    );
    expect(() => parseEnabledUpdate({ enabled: 'yes' })).toThrow(
      /must be a boolean/,
    );
  });
});
