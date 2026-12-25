/**
 * Applied policy for Food Log entries that existed before Core v2 Step 5.
 * New entries are always PERSONAL.
 *
 * The SQL migration writes PERSONAL. Switching existing rows to HOUSEHOLD
 * is the small adjustment in docs/food-log-migration.md: update
 * FoodLogAccessMigration.policy and FoodLogEntry.ownershipScope for rows
 * created before cutoffAt.
 */
export const FOOD_LOG_EXISTING_ACCESS_POLICY = 'PERSONAL' as const;

export type FoodLogExistingAccessPolicy =
  typeof FOOD_LOG_EXISTING_ACCESS_POLICY | 'HOUSEHOLD';
