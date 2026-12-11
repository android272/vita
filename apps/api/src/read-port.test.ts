import { describe, expect, it } from 'vitest';
import { readPort } from './read-port.js';

describe('readPort', () => {
  it('uses the fallback when PORT is missing or blank', () => {
    expect(readPort(undefined, 3001)).toBe(3001);
    expect(readPort('   ', 3001)).toBe(3001);
  });

  it('parses a valid port', () => {
    expect(readPort('4000', 3001)).toBe(4000);
  });

  it('throws when PORT is not a usable TCP port', () => {
    expect(() => readPort('0', 3001)).toThrow(/Invalid PORT "0"/);
    expect(() => readPort('65536', 3001)).toThrow(/Invalid PORT "65536"/);
    expect(() => readPort('abc', 3001)).toThrow(/Invalid PORT "abc"/);
  });

  it('throws when the fallback port is unusable', () => {
    expect(() => readPort(undefined, 0)).toThrow(/Invalid fallback port 0/);
  });
});
