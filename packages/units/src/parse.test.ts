import { describe, expect, it } from 'vitest';
import {
  UNIT_IDS,
  UnknownUnitError,
  UnparseableQuantityError,
  getUnit,
  parseQuantity,
} from './index.js';

describe('parseQuantity', () => {
  it('parses mixed fractions, simple fractions, and decimals', () => {
    expect(parseQuantity('1 1/2 cups')).toEqual({ amount: 1.5, unit: 'cup' });
    expect(parseQuantity('1-1/2 cups')).toEqual({ amount: 1.5, unit: 'cup' });
    expect(parseQuantity('0 1/2 tsp')).toEqual({ amount: 0.5, unit: 'tsp' });
    expect(parseQuantity('1/4 tsp')).toEqual({ amount: 0.25, unit: 'tsp' });
    expect(parseQuantity('2/4 tbsp')).toEqual({ amount: 0.5, unit: 'tbsp' });
    expect(parseQuantity('2.5 kg')).toEqual({ amount: 2.5, unit: 'kg' });
    expect(parseQuantity('.5 g')).toEqual({ amount: 0.5, unit: 'g' });
    expect(parseQuantity('2 cloves')).toEqual({ amount: 2, unit: 'clove' });
    expect(parseQuantity('1500 mL')).toEqual({ amount: 1500, unit: 'mL' });
    expect(parseQuantity('  3   fl oz  ')).toEqual({
      amount: 3,
      unit: 'fl oz',
    });
  });

  it('parses Unicode fractions and plural or alias names', () => {
    expect(parseQuantity('1½ cups')).toEqual({ amount: 1.5, unit: 'cup' });
    expect(parseQuantity('1 ½ cups')).toEqual({ amount: 1.5, unit: 'cup' });
    expect(parseQuantity('¼ tsp')).toEqual({ amount: 0.25, unit: 'tsp' });
    expect(parseQuantity('2 teaspoons')).toEqual({ amount: 2, unit: 'tsp' });
    expect(parseQuantity('1 Tablespoon')).toEqual({ amount: 1, unit: 'tbsp' });
    expect(parseQuantity('2 TBS')).toEqual({ amount: 2, unit: 'tbsp' });
    expect(parseQuantity('8 fluid ounces')).toEqual({
      amount: 8,
      unit: 'fl oz',
    });
    expect(parseQuantity('1 fl. oz.')).toEqual({ amount: 1, unit: 'fl oz' });
    expect(parseQuantity('1 floz')).toEqual({ amount: 1, unit: 'fl oz' });
    expect(parseQuantity('2 c')).toEqual({ amount: 2, unit: 'cup' });
    expect(parseQuantity('1 pint')).toEqual({ amount: 1, unit: 'pint' });
    expect(parseQuantity('1 qt')).toEqual({ amount: 1, unit: 'quart' });
    expect(parseQuantity('1 gal')).toEqual({ amount: 1, unit: 'gallon' });
    expect(parseQuantity('250 ml')).toEqual({ amount: 250, unit: 'mL' });
    expect(parseQuantity('1 millilitre')).toEqual({ amount: 1, unit: 'mL' });
    expect(parseQuantity('1.5 L')).toEqual({ amount: 1.5, unit: 'L' });
    expect(parseQuantity('2 litres')).toEqual({ amount: 2, unit: 'L' });
    expect(parseQuantity('500 mg')).toEqual({ amount: 500, unit: 'mg' });
    expect(parseQuantity('2 grams')).toEqual({ amount: 2, unit: 'g' });
    expect(parseQuantity('2 kilograms')).toEqual({ amount: 2, unit: 'kg' });
    expect(parseQuantity('4 ounces')).toEqual({ amount: 4, unit: 'oz' });
    expect(parseQuantity('2 lbs')).toEqual({ amount: 2, unit: 'lb' });
    expect(parseQuantity('180 cm')).toEqual({ amount: 180, unit: 'cm' });
    expect(parseQuantity('5 feet')).toEqual({ amount: 5, unit: 'ft' });
    expect(parseQuantity('6 inches')).toEqual({ amount: 6, unit: 'in' });
    expect(parseQuantity('1 meter')).toEqual({ amount: 1, unit: 'm' });
    expect(parseQuantity('2 metres')).toEqual({ amount: 2, unit: 'm' });
    expect(parseQuantity('12 millimeters')).toEqual({ amount: 12, unit: 'mm' });
    expect(parseQuantity('2.5 centimetres')).toEqual({
      amount: 2.5,
      unit: 'cm',
    });
    expect(parseQuantity('3 count')).toEqual({ amount: 3, unit: 'each' });
    expect(parseQuantity('3 counts')).toEqual({ amount: 3, unit: 'each' });
    expect(parseQuantity('1 ea')).toEqual({ amount: 1, unit: 'each' });
    expect(parseQuantity('2 pinches')).toEqual({ amount: 2, unit: 'pinch' });
    expect(parseQuantity('1 dash')).toEqual({ amount: 1, unit: 'dash' });
    expect(parseQuantity('2 dashes')).toEqual({ amount: 2, unit: 'dash' });
    expect(parseQuantity('1 slice')).toEqual({ amount: 1, unit: 'slice' });
    expect(parseQuantity('2 slices')).toEqual({ amount: 2, unit: 'slice' });
  });

  it('accepts every documented alias for every unit', () => {
    for (const id of UNIT_IDS) {
      const definition = getUnit(id);
      const names = new Set<string>([
        definition.id,
        definition.symbol,
        definition.singular,
        definition.plural,
        ...definition.aliases,
      ]);
      for (const name of names) {
        expect(parseQuantity(`2 ${name}`)).toEqual({ amount: 2, unit: id });
        expect(parseQuantity(`2 ${name.toUpperCase()}`)).toEqual({
          amount: 2,
          unit: id,
        });
      }
    }
  });

  it('rejects empty, incomplete, and unknown input with a typed error', () => {
    const unparseable = [
      '',
      '   ',
      'cups',
      '1',
      '1/2',
      '1-2 cups',
      '1/0 cup',
      '1/2/3 cup',
      '-1 cup',
      '1.2.3 kg',
      '+2 kg',
      '1e3 g',
      '2.',
      'about 2 cups',
    ];
    for (const input of unparseable) {
      expect(() => parseQuantity(input), input).toThrow(
        UnparseableQuantityError,
      );
      try {
        parseQuantity(input);
      } catch (error) {
        expect(error).toBeInstanceOf(UnparseableQuantityError);
        expect((error as UnparseableQuantityError).code).toBe('UNPARSEABLE');
        expect((error as Error).message.length).toBeGreaterThan(0);
      }
    }

    expect(() => parseQuantity('1 widget')).toThrow(UnknownUnitError);
    expect(() => parseQuantity('1 cup of flour')).toThrow(UnknownUnitError);
    try {
      parseQuantity('1 widget');
    } catch (error) {
      expect(error).toBeInstanceOf(UnknownUnitError);
      expect((error as UnknownUnitError).code).toBe('UNKNOWN_UNIT');
      expect((error as Error).message).toMatch(/widget/);
      expect((error as Error).message).toMatch(/tsp/);
    }

    expect(() => parseQuantity(1 as unknown as string)).toThrow(
      UnparseableQuantityError,
    );
  });
});
