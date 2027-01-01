import { NutritionIngestionError } from '../nutrition-ingestion.error.js';
import { streamNutritionFileText } from './nutrition-file-stream.js';
import { NUTRITION_RECORD_MAX_BYTES } from './nutrition-stream-limits.js';

export interface NutritionCsvRecord {
  readonly recordNumber: number;
  readonly fields: readonly string[];
}

export interface NutritionCsvStreamOptions {
  fileName: string;
  delimiter?: ',' | '\t';
  maxRecordBytes?: number;
}

/**
 * Incremental CSV or tab-separated parser.
 * Quoted fields may contain the delimiter, quotes (as ""), and newlines.
 * A quote that is not closed, or a quote inside an unquoted field, is an error.
 */
export class NutritionCsvStreamParser {
  private readonly delimiter: ',' | '\t';
  private readonly fileName: string;
  private readonly maxRecordBytes: number;
  private row: string[] = [];
  private field = '';
  private inQuotes = false;
  private closedQuote = false;
  private rowStarted = false;
  private recordNumber = 0;
  private recordBytes = 0;
  private sawBom = false;
  private started = false;
  private pendingCr = false;

  constructor(options: NutritionCsvStreamOptions) {
    this.delimiter = options.delimiter ?? ',';
    this.fileName = options.fileName;
    this.maxRecordBytes = options.maxRecordBytes ?? NUTRITION_RECORD_MAX_BYTES;
  }

  push(text: string): NutritionCsvRecord[] {
    const records: NutritionCsvRecord[] = [];
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index];
      if (char === undefined) {
        break;
      }
      if (!this.started) {
        this.started = true;
        if (char === '\uFEFF') {
          this.sawBom = true;
          continue;
        }
      }
      this.consume(char, records);
    }
    return records;
  }

  finish(): NutritionCsvRecord[] {
    const records: NutritionCsvRecord[] = [];
    if (this.pendingCr) {
      this.pendingCr = false;
      this.endRecord(records);
    }
    if (this.inQuotes) {
      throw new NutritionIngestionError('A CSV quote was not closed.');
    }
    if (this.rowStarted || this.row.length > 0 || this.field.length > 0) {
      this.endRecord(records);
    }
    return records;
  }

  private consume(char: string, records: NutritionCsvRecord[]): void {
    if (this.pendingCr) {
      this.pendingCr = false;
      if (char === '\n') {
        this.endRecord(records);
        return;
      }
      this.endRecord(records);
    }

    this.recordBytes += utf8Size(char);
    if (this.recordBytes > this.maxRecordBytes) {
      throw new NutritionIngestionError(
        `${this.fileName} record ${this.recordNumber + 1} is larger than ${this.maxRecordBytes} bytes.`,
      );
    }

    if (this.inQuotes) {
      if (char === '"') {
        this.closedQuote = true;
        this.inQuotes = false;
      } else {
        this.field += char;
      }
      this.rowStarted = true;
      return;
    }

    if (this.closedQuote && char === '"') {
      this.field += '"';
      this.inQuotes = true;
      this.closedQuote = false;
      this.rowStarted = true;
      return;
    }

    if (char === '"') {
      if (this.field.length > 0 || this.closedQuote) {
        throw new NutritionIngestionError(
          'A quote appeared inside an unquoted CSV field.',
        );
      }
      this.inQuotes = true;
      this.rowStarted = true;
      return;
    }

    if (char === this.delimiter) {
      this.pushField();
      this.rowStarted = true;
      return;
    }

    if (char === '\n') {
      this.endRecord(records);
      return;
    }
    if (char === '\r') {
      this.pendingCr = true;
      return;
    }

    if (this.closedQuote) {
      throw new NutritionIngestionError(
        'A quote appeared inside an unquoted CSV field.',
      );
    }
    this.field += char;
    this.rowStarted = true;
  }

  private pushField(): void {
    this.row.push(this.field);
    this.field = '';
    this.closedQuote = false;
  }

  private endRecord(records: NutritionCsvRecord[]): void {
    if (!(this.rowStarted || this.row.length > 0 || this.field.length > 0)) {
      this.recordBytes = 0;
      return;
    }
    this.pushField();
    this.recordNumber += 1;
    records.push({ recordNumber: this.recordNumber, fields: this.row });
    this.row = [];
    this.rowStarted = false;
    this.recordBytes = 0;
  }
}

export async function* streamNutritionCsvRecords(
  path: string,
  options: NutritionCsvStreamOptions,
): AsyncGenerator<NutritionCsvRecord> {
  const parser = new NutritionCsvStreamParser(options);
  let recordNumber = 1;
  try {
    for await (const chunk of streamNutritionFileText(path, options.fileName)) {
      for (const record of parser.push(chunk)) {
        recordNumber = record.recordNumber;
        yield record;
      }
    }
    for (const record of parser.finish()) {
      recordNumber = record.recordNumber;
      yield record;
    }
  } catch (error: unknown) {
    if (
      error instanceof NutritionIngestionError &&
      /gzip data is truncated/.test(error.message)
    ) {
      throw new NutritionIngestionError(
        `${options.fileName} record ${recordNumber} gzip data is truncated.`,
      );
    }
    throw error;
  }
}

function utf8Size(char: string): number {
  const code = char.codePointAt(0) ?? 0;
  if (code <= 0x7f) {
    return 1;
  }
  if (code <= 0x7ff) {
    return 2;
  }
  if (code <= 0xffff) {
    return 3;
  }
  return 4;
}
