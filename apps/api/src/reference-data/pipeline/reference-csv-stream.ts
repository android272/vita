import { ReferenceImportError } from './reference-import.error.js';
import { streamReferenceFileText } from './reference-file-stream.js';
import { REFERENCE_RECORD_MAX_BYTES } from './reference-stream-limits.js';

export interface ReferenceCsvRecord {
  readonly recordNumber: number;
  readonly fields: readonly string[];
}

export interface ReferenceCsvStreamOptions {
  fileName: string;
  delimiter?: ',' | '\t';
  maxRecordBytes?: number;
}

/**
 * Incremental CSV or tab-separated parser.
 * Quoted fields may contain the delimiter, quotes (as ""), and newlines.
 * A quote that is not closed, or a quote inside an unquoted field, is an error.
 */
export class ReferenceCsvStreamParser {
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

  constructor(options: ReferenceCsvStreamOptions) {
    this.delimiter = options.delimiter ?? ',';
    this.fileName = options.fileName;
    this.maxRecordBytes = options.maxRecordBytes ?? REFERENCE_RECORD_MAX_BYTES;
  }

  push(text: string): ReferenceCsvRecord[] {
    const records: ReferenceCsvRecord[] = [];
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

  finish(): ReferenceCsvRecord[] {
    const records: ReferenceCsvRecord[] = [];
    if (this.pendingCr) {
      this.pendingCr = false;
      this.endRecord(records);
    }
    if (this.inQuotes) {
      throw new ReferenceImportError('A CSV quote was not closed.');
    }
    if (this.rowStarted || this.row.length > 0 || this.field.length > 0) {
      this.endRecord(records);
    }
    return records;
  }

  private consume(char: string, records: ReferenceCsvRecord[]): void {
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
      throw new ReferenceImportError(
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
        throw new ReferenceImportError(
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
      throw new ReferenceImportError(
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

  private endRecord(records: ReferenceCsvRecord[]): void {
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

export async function* streamReferenceCsvRecords(
  path: string,
  options: ReferenceCsvStreamOptions,
): AsyncGenerator<ReferenceCsvRecord> {
  const parser = new ReferenceCsvStreamParser(options);
  let recordNumber = 1;
  try {
    for await (const chunk of streamReferenceFileText(path, options.fileName)) {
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
      error instanceof ReferenceImportError &&
      /gzip data is truncated/.test(error.message)
    ) {
      throw new ReferenceImportError(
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
