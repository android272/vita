import { NutritionIngestionError } from './nutrition-ingestion.error.js';

export interface ParsedCsv {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

/**
 * Parse one CSV document.
 * Quoted fields may contain commas, quotes (as ""), and newlines.
 * A quote that is not closed, or a quote inside an unquoted field, is an error.
 */
export function parseCsv(text: string): ParsedCsv {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const table: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let closedQuote = false;
  let rowStarted = false;

  const pushField = (): void => {
    row.push(field);
    field = '';
    closedQuote = false;
  };

  const pushRow = (): void => {
    pushField();
    table.push(row);
    row = [];
    rowStarted = false;
  };

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === undefined) {
      break;
    }
    if (inQuotes) {
      if (char === '"') {
        if (source[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          closedQuote = true;
        }
      } else {
        field += char;
      }
      rowStarted = true;
      continue;
    }

    if (char === '"') {
      if (field.length > 0 || closedQuote) {
        throw new NutritionIngestionError(
          'A quote appeared inside an unquoted CSV field.',
        );
      }
      inQuotes = true;
      rowStarted = true;
      continue;
    }

    if (char === ',') {
      pushField();
      rowStarted = true;
      continue;
    }

    if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') {
        index += 1;
      }
      if (rowStarted || row.length > 0 || field.length > 0) {
        pushRow();
      }
      continue;
    }

    if (closedQuote) {
      throw new NutritionIngestionError(
        'A quote appeared inside an unquoted CSV field.',
      );
    }
    field += char;
    rowStarted = true;
  }

  if (inQuotes) {
    throw new NutritionIngestionError('A CSV quote was not closed.');
  }
  if (rowStarted || row.length > 0 || field.length > 0) {
    pushRow();
  }
  const header = table[0];
  if (header === undefined) {
    throw new NutritionIngestionError('The CSV has no header row.');
  }
  return { headers: header, rows: table.slice(1) };
}
