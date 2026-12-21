/** Module id used for Core reference-import checks. `core` is not a product module. */
export const CORE_REFERENCE_MODULE_ID = 'core';

/** Permission recorded for a USDA bulk import. Household members do not receive it from a module manifest. */
export const NUTRITION_IMPORT_PERMISSION = 'nutrition:import';

export const CORE_REFERENCE_PERMISSIONS = [
  NUTRITION_IMPORT_PERMISSION,
] as const;
