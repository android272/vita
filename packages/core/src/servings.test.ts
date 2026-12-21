import { describe, expect, it } from 'vitest';
import {
  InvalidServingsScaleError,
  scaleServings,
  type ScaleServingsInput,
} from './servings.js';

describe('scaleServings', () => {
  it('doubles a quantity when servings double', () => {
    const result = scaleServings({
      fromServings: '2',
      toServings: 4,
      lines: [{ id: 'broth', quantity: '1.50' }],
    });

    expect(result).toEqual({
      fromServings: '2',
      toServings: '4',
      factor: '2',
      lines: [{ id: 'broth', quantity: '3' }],
    });
  });

  it('halves a quantity and keeps an exact eighth', () => {
    expect(
      scaleServings({
        fromServings: 4,
        toServings: '2',
        lines: [
          { id: 'flour', quantity: 3 },
          { id: 'salt', quantity: '0.125' },
        ],
      }).lines,
    ).toEqual([
      { id: 'flour', quantity: '1.5' },
      { id: 'salt', quantity: '0.0625' },
    ]);
  });

  it('rounds a repeating fraction half away from zero to 6 places', () => {
    expect(scaleOne({ fromServings: 3, toServings: 1, quantity: 1 })).toBe(
      '0.333333',
    );
    expect(scaleOne({ fromServings: 3, toServings: 2, quantity: '1' })).toBe(
      '0.666667',
    );
    expect(scaleOne({ fromServings: '6', toServings: '1', quantity: 1 })).toBe(
      '0.166667',
    );
    expect(
      scaleServings({
        fromServings: 3,
        toServings: 1,
        lines: [{ id: 'milk', quantity: 1 }],
      }).factor,
    ).toBe('0.333333');
  });

  it('keeps the same servings and strips trailing zeros', () => {
    const result = scaleServings({
      fromServings: '4.0',
      toServings: '4.000',
      lines: [{ id: 'oil', quantity: '2.50' }],
    });

    expect(result.fromServings).toBe('4');
    expect(result.toServings).toBe('4');
    expect(result.factor).toBe('1');
    expect(result.lines).toEqual([{ id: 'oil', quantity: '2.5' }]);
  });

  it('scales zero to zero and leaves the input unchanged', () => {
    const input: ScaleServingsInput = {
      fromServings: '2',
      toServings: '6',
      lines: [{ id: 'optional', quantity: '0.0' }],
    };
    const frozen = structuredClone(input);

    expect(scaleServings(input).lines).toEqual([
      { id: 'optional', quantity: '0' },
    ]);
    expect(input).toEqual(frozen);
  });

  it('returns an empty line list when there is nothing to scale', () => {
    expect(
      scaleServings({ fromServings: 1, toServings: '2.5', lines: [] }),
    ).toEqual({
      fromServings: '1',
      toServings: '2.5',
      factor: '2.5',
      lines: [],
    });
  });

  it('preserves line order and trims ids', () => {
    const result = scaleServings({
      fromServings: 1,
      toServings: 1,
      lines: [
        { id: '  second  ', quantity: '2' },
        { id: 'first', quantity: '1' },
      ],
    });

    expect(result.lines.map((line) => line.id)).toEqual(['second', 'first']);
  });

  it('rejects servings that are not a positive decimal', () => {
    expect(() =>
      scaleServings({ fromServings: 0, toServings: 1, lines: [] }),
    ).toThrow(InvalidServingsScaleError);
    expect(() =>
      scaleServings({ fromServings: 2, toServings: -1, lines: [] }),
    ).toThrow(/toServings cannot be negative/);
    expect(() =>
      scaleServings({ fromServings: '  ', toServings: 1, lines: [] }),
    ).toThrow(InvalidServingsScaleError);
    expect(() =>
      scaleServings({ fromServings: Number.NaN, toServings: 1, lines: [] }),
    ).toThrow(/finite number/);
    expect(() =>
      scaleServings({
        fromServings: Number.POSITIVE_INFINITY,
        toServings: 1,
        lines: [],
      }),
    ).toThrow(InvalidServingsScaleError);
    expect(() =>
      scaleServings({ fromServings: '1e2', toServings: 1, lines: [] }),
    ).toThrow(/decimal/);
  });

  it('rejects a bad line, a duplicate id, and a negative quantity', () => {
    expect(() =>
      scaleServings({
        fromServings: 1,
        toServings: 2,
        lines: [{ id: '   ', quantity: 1 }],
      }),
    ).toThrow(/Line id is required/);
    expect(() =>
      scaleServings({
        fromServings: 1,
        toServings: 2,
        lines: [
          { id: 'salt', quantity: 1 },
          { id: 'salt', quantity: 2 },
        ],
      }),
    ).toThrow(/duplicated/);
    expect(() =>
      scaleServings({
        fromServings: 1,
        toServings: 2,
        lines: [{ id: 'salt', quantity: -1 }],
      }),
    ).toThrow(/cannot be negative/);
  });

  it('rejects a quantity that overflows or underflows the decimal', () => {
    expect(() =>
      scaleServings({
        fromServings: 1,
        toServings: 10,
        lines: [{ id: 'flour', quantity: '999999999999' }],
      }),
    ).toThrow(/too large/);
    expect(() =>
      scaleServings({
        fromServings: '1000000',
        toServings: 1,
        lines: [{ id: 'spice', quantity: '0.000001' }],
      }),
    ).toThrow(/too small/);
  });
});

function scaleOne(input: {
  fromServings: string | number;
  toServings: string | number;
  quantity: string | number;
}): string {
  const result = scaleServings({
    fromServings: input.fromServings,
    toServings: input.toServings,
    lines: [{ id: 'line', quantity: input.quantity }],
  });
  const line = result.lines[0];
  if (line === undefined) {
    throw new Error('Expected one scaled line.');
  }
  return line.quantity;
}
