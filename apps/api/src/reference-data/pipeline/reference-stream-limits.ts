/**
 * Shared bounds for streamed reference-data imports.
 * A single record larger than this is treated as corrupt or truncated.
 */
export const REFERENCE_RECORD_MAX_BYTES = 1_048_576;

/** Rows collected before a streamed batch is handed to the writer. */
export const REFERENCE_STREAM_BATCH_ROWS = 500;

/** Bytes collected before a streamed batch is handed to the writer. */
export const REFERENCE_STREAM_BATCH_BYTES = 1_048_576;

/** Peak heap growth allowed for the streamed large-file memory test. */
export const REFERENCE_STREAM_MEMORY_BOUND_BYTES = 48 * 1024 * 1024;
