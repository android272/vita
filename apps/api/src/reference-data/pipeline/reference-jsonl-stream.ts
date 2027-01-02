import { ReferenceImportError } from './reference-import.error.js';
import { streamReferenceFileText } from './reference-file-stream.js';
import { REFERENCE_RECORD_MAX_BYTES } from './reference-stream-limits.js';

export interface ReferenceJsonlRecord {
  readonly recordNumber: number;
  readonly value: unknown;
}

export interface ReferenceJsonlStreamOptions {
  fileName: string;
  maxRecordBytes?: number;
}

/**
 * Incremental JSON Lines parser. Each non-empty line is one JSON value.
 */
export async function* streamReferenceJsonlRecords(
  path: string,
  options: ReferenceJsonlStreamOptions,
): AsyncGenerator<ReferenceJsonlRecord> {
  const maxRecordBytes = options.maxRecordBytes ?? REFERENCE_RECORD_MAX_BYTES;
  let buffer = '';
  let recordNumber = 0;
  let started = false;

  const emitLine = function* (line: string): Generator<ReferenceJsonlRecord> {
    const trimmed = line.endsWith('\r') ? line.slice(0, -1) : line;
    if (trimmed.trim() === '') {
      return;
    }
    recordNumber += 1;
    const bytes = Buffer.byteLength(trimmed, 'utf8');
    if (bytes > maxRecordBytes) {
      throw new ReferenceImportError(
        `${options.fileName} record ${recordNumber} is larger than ${maxRecordBytes} bytes.`,
      );
    }
    try {
      yield { recordNumber, value: JSON.parse(trimmed) as unknown };
    } catch {
      throw new ReferenceImportError(
        `${options.fileName} record ${recordNumber} is not valid JSON.`,
      );
    }
  };

  for await (const chunk of streamReferenceFileText(path, options.fileName)) {
    let text = chunk;
    if (!started) {
      started = true;
      if (text.charCodeAt(0) === 0xfeff) {
        text = text.slice(1);
      }
    }
    buffer += text;
    if (
      Buffer.byteLength(buffer, 'utf8') > maxRecordBytes &&
      !buffer.includes('\n')
    ) {
      throw new ReferenceImportError(
        `${options.fileName} record ${recordNumber + 1} is larger than ${maxRecordBytes} bytes.`,
      );
    }
    let newline = buffer.indexOf('\n');
    while (newline !== -1) {
      const line = buffer.slice(0, newline);
      buffer = buffer.slice(newline + 1);
      yield* emitLine(line);
      newline = buffer.indexOf('\n');
    }
  }
  if (buffer.length > 0) {
    yield* emitLine(buffer);
  }
}
