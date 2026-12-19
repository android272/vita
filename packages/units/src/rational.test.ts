import { describe, expect, it } from 'vitest';
import { InvalidAmountError } from './errors.js';
import { ratFromNumber, ratMul, ratToNumber, rational } from './rational.js';

describe('ratToNumber', () => {
  it('returns exact integers and the nearest binary64 for simple ratios', () => {
    expect(ratToNumber(rational(0n))).toBe(0);
    expect(ratToNumber(rational(1n))).toBe(1);
    expect(ratToNumber(rational(-3n, 1n))).toBe(-3);
    expect(ratToNumber(rational(1n, 2n))).toBe(0.5);
    expect(ratToNumber(rational(1n, 10n))).toBe(0.1);
    expect(ratToNumber(rational(1n, 3n))).toBe(1 / 3);
    expect(ratToNumber(rational(3785411784n, 1000000n))).toBe(
      3785411784 / 1000000,
    );
    expect(ratToNumber(rational(45359237n, 100n))).toBe(45359237 / 100);
  });

  it('round-trips every binary64 value in a fixed sample', () => {
    const samples = [
      0,
      1,
      -1,
      0.1,
      -0.1,
      0.5,
      2,
      10,
      1 / 3,
      Number.MIN_VALUE,
      -Number.MIN_VALUE,
      Number.MAX_VALUE,
      Number.MIN_VALUE * 3,
      1e-320,
      -1e-320,
      1e308,
      -1e308,
      1e-308,
      236.5882365,
      3785.411784,
      0.45359237,
      4.92892159375,
    ];
    for (const sample of samples) {
      expect(ratToNumber(ratFromNumber(sample))).toBe(sample);
    }

    const random = mulberry32(0x517a);
    for (let index = 0; index < 200; index += 1) {
      const bits = randomBits(random);
      const buffer = new ArrayBuffer(8);
      const view = new DataView(buffer);
      view.setBigUint64(0, bits, false);
      const value = view.getFloat64(0, false);
      if (!Number.isFinite(value) || value === 0) {
        continue;
      }
      expect(ratToNumber(ratFromNumber(value))).toBe(value);
    }
  });

  it('converts a non-safe product of two ratios', () => {
    const product = ratMul(ratFromNumber(0.1), rational(3785411784n, 1000000n));
    const received = ratToNumber(product);
    const expected = 0.1 * (3785411784 / 1000000);
    expect(Math.abs(received - expected)).toBeLessThan(
      Math.abs(expected) * 1e-12,
    );
  });

  it('rejects values that are not finite numbers', () => {
    expect(() => ratFromNumber(Number.NaN)).toThrow(InvalidAmountError);
    expect(() => ratFromNumber(Number.POSITIVE_INFINITY)).toThrow(
      InvalidAmountError,
    );
    expect(() => ratFromNumber(Number.NEGATIVE_INFINITY)).toThrow(
      InvalidAmountError,
    );
    expect(ratToNumber(ratFromNumber(-0))).toBe(0);
  });
});

function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function randomBits(random: () => number): bigint {
  let bits = 0n;
  for (let index = 0; index < 4; index += 1) {
    bits = (bits << 16n) | BigInt(Math.floor(random() * 0x10000));
  }
  return bits;
}
