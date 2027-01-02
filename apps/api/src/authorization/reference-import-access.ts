/** Module id used for Core reference-import checks. `core` is not a product module. */
export const CORE_REFERENCE_MODULE_ID = 'core';

/** Permission recorded for a USDA bulk import. Household members do not receive it from a module manifest. */
export const NUTRITION_IMPORT_PERMISSION = 'nutrition:import';

/** Core permission for reading instance-wide and household reference data. */
export const REFERENCE_DATA_READ_PERMISSION = 'reference-data:read';

/** Core permission for writing custom household reference data. */
export const REFERENCE_DATA_WRITE_PERMISSION = 'reference-data:write';

export const CORE_REFERENCE_PERMISSIONS = [
  NUTRITION_IMPORT_PERMISSION,
  REFERENCE_DATA_READ_PERMISSION,
  REFERENCE_DATA_WRITE_PERMISSION,
] as const;

export const REFERENCE_ENTITY_RESOURCE = 'reference-entity';
