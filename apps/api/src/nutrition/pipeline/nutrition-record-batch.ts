import {
  NUTRITION_STREAM_BATCH_BYTES,
  NUTRITION_STREAM_BATCH_ROWS,
} from './nutrition-stream-limits.js';

export interface NutritionBatchLimits {
  maxRows?: number;
  maxBytes?: number;
}

/**
 * Collect streamed records into batches limited by row count and bytes.
 * The next record is read only after the caller finishes the previous batch,
 * so a slow writer applies backpressure to the reader.
 */
export async function* batchNutritionRecords<T>(
  records: AsyncIterable<T>,
  sizeOf: (record: T) => number,
  limits: NutritionBatchLimits = {},
): AsyncGenerator<T[]> {
  const maxRows = limits.maxRows ?? NUTRITION_STREAM_BATCH_ROWS;
  const maxBytes = limits.maxBytes ?? NUTRITION_STREAM_BATCH_BYTES;
  let batch: T[] = [];
  let bytes = 0;
  for await (const record of records) {
    const size = Math.max(0, sizeOf(record));
    if (
      batch.length > 0 &&
      (batch.length >= maxRows || bytes + size > maxBytes)
    ) {
      yield batch;
      batch = [];
      bytes = 0;
    }
    batch.push(record);
    bytes += size;
  }
  if (batch.length > 0) {
    yield batch;
  }
}

export function csvRecordBytes(fields: readonly string[]): number {
  let total = 0;
  for (const field of fields) {
    total += Buffer.byteLength(field, 'utf8') + 1;
  }
  return total;
}
