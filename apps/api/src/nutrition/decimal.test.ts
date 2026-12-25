import { describe, expect, it } from 'vitest';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';
import {
  isPositiveDecimal,
  normalizeDecimal,
  normalizeNutrientAmount,
} from './decimal.js';

describe('normalizeDecimal', () => {
  it('canonicalizes a strict DECIMAL(16, 6) value', () => {
    expect(normalizeDecimal('2.0')).toBe('2');
    expect(normalizeDecimal('00.50')).toBe('0.5');
    expect(normalizeDecimal('33.90')).toBe('33.9');
  });

  it('rejects scientific notation and more than 6 decimal places', () => {
    expect(() => normalizeDecimal('5.625E-4')).toThrow(NutritionIngestionError);
    expect(() => normalizeDecimal('15.6511625')).toThrow(
      NutritionIngestionError,
    );
    expect(() => normalizeDecimal('-0.0602')).toThrow(NutritionIngestionError);
    expect(isPositiveDecimal('0')).toBe(false);
  });
});

describe('normalizeNutrientAmount', () => {
  it('expands scientific notation with exact decimal arithmetic', () => {
    expect(normalizeNutrientAmount('5.625E-4')).toBe('0.000563');
    expect(normalizeNutrientAmount('1.2e-7')).toBe('0');
    expect(normalizeNutrientAmount('1.23E2')).toBe('123');
  });

  it('rounds half-up to 6 decimal places', () => {
    expect(normalizeNutrientAmount('15.6511625')).toBe('15.651163');
    expect(normalizeNutrientAmount('0.0000005')).toBe('0.000001');
    expect(normalizeNutrientAmount('9.9999995')).toBe('10');
  });

  it('skips negative nutrient amounts', () => {
    expect(normalizeNutrientAmount('-0.0602')).toBeNull();
    expect(normalizeNutrientAmount('-0.705')).toBeNull();
    expect(normalizeNutrientAmount('-1.2e-3')).toBeNull();
  });

  it('keeps zero and ordinary amounts', () => {
    expect(normalizeNutrientAmount('0')).toBe('0');
    expect(normalizeNutrientAmount('7.90')).toBe('7.9');
  });

  it('rejects a value that is not a number', () => {
    expect(() => normalizeNutrientAmount('nope')).toThrow(
      NutritionIngestionError,
    );
  });
});
