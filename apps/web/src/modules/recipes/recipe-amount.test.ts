import { describe, expect, it } from 'vitest';
import { RecipeAmountError, parseKitchenAmount } from './recipe-amount';

describe('parseKitchenAmount', () => {
  it.each([
    ['1 1/2', '1.5'],
    ['3/4', '0.75'],
    ['0.5', '0.5'],
    ['2', '2'],
    ['2.0', '2'],
    ['1-1/2', '1.5'],
    ['1½', '1.5'],
    ['⅓', '0.333333'],
    ['1/3', '0.333333'],
    ['2/3', '0.666667'],
  ])('parses %s as %s', (input, expected) => {
    expect(parseKitchenAmount(input)).toBe(expected);
  });

  it.each(['', '   ', 'abc', '1/0', '0', '0.0', '-1', '1 2', '1/2/3'])(
    'rejects %s',
    (input) => {
      expect(() => parseKitchenAmount(input)).toThrow(RecipeAmountError);
    },
  );

  it('names the field in the message', () => {
    expect(() => parseKitchenAmount('nope', 'Servings')).toThrow(
      'Servings must be a number, decimal, or fraction such as 1 1/2.',
    );
    expect(() => parseKitchenAmount('-2', 'Quantity')).toThrow(
      'Quantity cannot be negative.',
    );
    expect(() => parseKitchenAmount('0', 'Quantity')).toThrow(
      'Quantity must be greater than zero.',
    );
  });
});
