import { describe, expect, it } from 'vitest';
import {
  KitchenAmountError,
  expandUnicodeFractions,
  formatIngredientAmountEdit,
  formatIngredientAmountView,
  parseIngredientAmount,
  parseKitchenAmount,
  scaleIngredientAmount,
} from './kitchen-amount.js';

describe('parseIngredientAmount', () => {
  it.each([
    ['1 1/2', '1.5', '1 1/2', 'fraction', '3', '2'],
    ['3/4', '0.75', '3/4', 'fraction', '3', '4'],
    ['1/3', '0.333333', '1/3', 'fraction', '1', '3'],
    ['2/3', '0.666667', '2/3', 'fraction', '2', '3'],
    ['0.5', '0.5', '0.5', 'decimal', '1', '2'],
    ['2', '2', '2', 'decimal', '2', '1'],
    ['2.0', '2', '2.0', 'decimal', '2', '1'],
    ['1-1/2', '1.5', '1 1/2', 'fraction', '3', '2'],
    ['1½', '1.5', '1 1/2', 'fraction', '3', '2'],
    ['⅓', '0.333333', '1/3', 'fraction', '1', '3'],
    ['½', '0.5', '1/2', 'fraction', '1', '2'],
  ] as const)(
    'parses %s as %s (%s)',
    (input, quantity, display, format, numerator, denominator) => {
      expect(parseIngredientAmount(input)).toEqual({
        quantity,
        display,
        format,
        numerator,
        denominator,
      });
    },
  );

  it('keeps decimal 0.5 distinct from fraction 1/2', () => {
    expect(parseIngredientAmount('0.5').format).toBe('decimal');
    expect(parseIngredientAmount('0.5').display).toBe('0.5');
    expect(parseIngredientAmount('1/2').format).toBe('fraction');
    expect(parseIngredientAmount('1/2').display).toBe('1/2');
  });

  it.each(['', '   ', 'abc', '1/0', '0', '0.0', '-1', '1 2', '1/2/3'])(
    'rejects %s',
    (input) => {
      expect(() => parseIngredientAmount(input)).toThrow(KitchenAmountError);
    },
  );
});

describe('parseKitchenAmount', () => {
  it.each([
    ['1 1/2', '1.5'],
    ['3/4', '0.75'],
    ['0.5', '0.5'],
    ['2', '2'],
    ['2.0', '2'],
    ['1/3', '0.333333'],
  ])('parses %s as decimal %s', (input, expected) => {
    expect(parseKitchenAmount(input)).toBe(expected);
  });
});

describe('formatIngredientAmountView', () => {
  it.each([
    ['1/2', '½'],
    ['1/3', '⅓'],
    ['2/3', '⅔'],
    ['1/4', '¼'],
    ['3/4', '¾'],
    ['1/8', '⅛'],
    ['3/8', '⅜'],
    ['5/8', '⅝'],
    ['7/8', '⅞'],
    ['1 1/2', '1 ½'],
  ])('renders fraction %s as %s', (display, view) => {
    expect(formatIngredientAmountView(display, 'fraction')).toBe(view);
  });

  it('keeps decimal-formatted values as decimals', () => {
    expect(formatIngredientAmountView('0.5', 'decimal')).toBe('0.5');
    expect(formatIngredientAmountView('0.5', 'decimal')).not.toBe('½');
  });
});

describe('formatIngredientAmountEdit', () => {
  it.each([
    ['1/3', '1/3'],
    ['1 1/2', '1 1/2'],
    ['0.5', '0.5'],
    ['⅓', '1/3'],
    ['1 ½', '1 1/2'],
  ])('round-trips %s as ASCII %s', (input, expected) => {
    expect(formatIngredientAmountEdit(input)).toBe(expected);
    expect(formatIngredientAmountEdit(input)).not.toMatch(/[½⅓⅔¼¾⅛⅜⅝⅞]/u);
  });
});

describe('scaleIngredientAmount', () => {
  it('scales fraction 1/3 exactly', () => {
    const third = parseIngredientAmount('1/3');
    expect(
      scaleIngredientAmount({
        ...third,
        fromServings: '1',
        toServings: '3',
      }),
    ).toMatchObject({ display: '1', view: '1', quantity: '1' });
    expect(
      scaleIngredientAmount({
        ...third,
        fromServings: '1',
        toServings: '2',
      }),
    ).toMatchObject({ display: '2/3', view: '⅔' });
  });

  it('scales mixed fraction 1 1/2 by 2 to 3', () => {
    const mixed = parseIngredientAmount('1 1/2');
    expect(
      scaleIngredientAmount({
        ...mixed,
        fromServings: '1',
        toServings: '2',
      }),
    ).toMatchObject({ display: '3', view: '3', quantity: '3' });
  });

  it('falls back to a clean decimal when the scale is not a cooking fraction', () => {
    const third = parseIngredientAmount('1/3');
    const scaled = scaleIngredientAmount({
      ...third,
      fromServings: '2',
      toServings: '1',
    });
    expect(scaled.format).toBe('decimal');
    expect(scaled.view).toBe('0.167');
  });

  it('keeps decimal 0.5 as a decimal after scaling', () => {
    const half = parseIngredientAmount('0.5');
    expect(
      scaleIngredientAmount({
        ...half,
        fromServings: '1',
        toServings: '2',
      }),
    ).toMatchObject({ format: 'decimal', display: '1', view: '1' });
    expect(
      scaleIngredientAmount({
        ...half,
        fromServings: '2',
        toServings: '1',
      }),
    ).toMatchObject({ format: 'decimal', display: '0.25', view: '0.25' });
  });
});

describe('expandUnicodeFractions', () => {
  it('turns pasted glyphs into clean ASCII while typing', () => {
    expect(expandUnicodeFractions('⅓')).toBe('1/3');
    expect(expandUnicodeFractions('½')).toBe('1/2');
    expect(expandUnicodeFractions('1½')).toBe('1 1/2');
    expect(expandUnicodeFractions('1⅓')).toBe('1 1/3');
    expect(expandUnicodeFractions('1 ⅓')).toBe('1 1/3');
    expect(expandUnicodeFractions('2 ¾')).toBe('2 3/4');
  });
});
