/**
 * Search contract (docs/MODULES.md section 10).
 * The provider drops inaccessible rows before Core ranks them.
 * The destination resolver is code bound under `id` by a later registry.
 */
export interface SearchContract {
  /** `<moduleId>.<name>`. */
  id: string;
  moduleId: string;
  /** Kebab-case record type, for example `recipe` or `shopping-item`. */
  recordType: string;
  permission: string;
  /** Domain fields Core may match. */
  fields: readonly string[];
  aliases: readonly string[];
}
