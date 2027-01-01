/**
 * Shared bounds for streamed nutrition imports.
 * A single record larger than this is treated as corrupt or truncated.
 */
export const NUTRITION_RECORD_MAX_BYTES = 1_048_576;

/** Rows collected before a streamed batch is handed to the writer. */
export const NUTRITION_STREAM_BATCH_ROWS = 500;

/** Bytes collected before a streamed batch is handed to the writer. */
export const NUTRITION_STREAM_BATCH_BYTES = 1_048_576;

/**
 * Small USDA lookup tables may stay in memory.
 * Nutrient definitions, categories, and measure units in FoodData Central
 * are hundreds of rows. These caps stop a corrupt file from filling RAM.
 */
export const NUTRITION_LOOKUP_NUTRIENT_LIMIT = 10_000;
export const NUTRITION_LOOKUP_CATEGORY_LIMIT = 10_000;
export const NUTRITION_LOOKUP_MEASURE_LIMIT = 10_000;
export const NUTRITION_FOUNDATION_ID_LIMIT = 50_000;

/** Peak heap growth allowed for the streamed large-file memory test. */
export const NUTRITION_STREAM_MEMORY_BOUND_BYTES = 48 * 1024 * 1024;
