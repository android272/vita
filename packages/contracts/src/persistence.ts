/**
 * Persistence contract (docs/MODULES.md section 12).
 * The module owns one Prisma file and no one else's models.
 * Core runs the single migration history. Modules do not migrate themselves.
 * This type names that file. It is not a `module.json` field.
 */
export interface PersistenceContract {
  moduleId: string;
  /** `prisma/schema/<moduleId>.prisma`. Core owns that directory. */
  schemaFile: string;
}
