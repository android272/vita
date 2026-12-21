import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.js';
import { NutritionIngestionError } from './nutrition-ingestion.error.js';

describe('parseCsv', () => {
  it('parses quotes, escaped quotes, and a newline inside a field', () => {
    const parsed = parseCsv(
      'fdc_id,description\r\n321358,"Hummus, commercial"\n167512,"say ""hi""\nstill milk"\n',
    );
    expect(parsed.headers).toEqual(['fdc_id', 'description']);
    expect(parsed.rows).toEqual([
      ['321358', 'Hummus, commercial'],
      ['167512', 'say "hi"\nstill milk'],
    ]);
  });

  it('strips a leading byte order mark and ignores a trailing newline', () => {
    const parsed = parseCsv('\uFEFFa,b\n1,2\n');
    expect(parsed.headers).toEqual(['a', 'b']);
    expect(parsed.rows).toEqual([['1', '2']]);
  });

  it('rejects a quote that is not closed', () => {
    expect(() => parseCsv('a\n"unterminated')).toThrow(NutritionIngestionError);
    expect(() => parseCsv('a\n"unterminated')).toThrow(
      'A CSV quote was not closed.',
    );
  });
});
