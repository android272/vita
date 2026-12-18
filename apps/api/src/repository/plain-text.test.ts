import { describe, expect, it } from 'vitest';
import { hasControlCharacter } from './plain-text.js';

describe('hasControlCharacter', () => {
  it('flags ASCII control characters and allows ordinary text', () => {
    expect(hasControlCharacter('Café household')).toBe(false);
    expect(hasControlCharacter('Ho\nme')).toBe(true);
    expect(hasControlCharacter('end\u007F')).toBe(true);
    expect(hasControlCharacter('space is fine')).toBe(false);
  });
});
