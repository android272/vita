import { describe, expect, it } from 'vitest';
import { VITA_SERVICE_NAME } from './index.js';

describe('VITA_SERVICE_NAME', () => {
  it('names the Vita service', () => {
    expect(VITA_SERVICE_NAME).toBe('vita');
  });
});
