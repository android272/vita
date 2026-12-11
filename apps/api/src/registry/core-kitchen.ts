/** Phase 1 kitchen modules. They start enabled on a new instance. */
export const CORE_KITCHEN_MODULE_IDS = [
  'recipes',
  'pantry',
  'meal-planning',
  'shopping',
  'food-log',
] as const;

export type CoreKitchenModuleId = (typeof CORE_KITCHEN_MODULE_IDS)[number];

const CORE_KITCHEN_MODULE_ID_SET: ReadonlySet<string> = new Set(
  CORE_KITCHEN_MODULE_IDS,
);

export function moduleDefaultsToEnabled(moduleId: string): boolean {
  return CORE_KITCHEN_MODULE_ID_SET.has(moduleId);
}

export function missingCoreKitchenModules(
  manifests: readonly { id: string }[],
): string[] {
  const ids = new Set(manifests.map((manifest) => manifest.id));
  return CORE_KITCHEN_MODULE_IDS.filter((id) => !ids.has(id));
}
