/**
 * Persistence contract (docs/MODULES.md section 12).
 * The module owns one Prisma file and no one else's models.
 * Core runs the single migration history. The schema folder split is later.
 * This type names that file. It is not a `module.json` field.
 */
export interface PersistenceContract {
  moduleId: string;
  /** `prisma/schema/<moduleId>.prisma` after the folder split. Core owns that directory. */
  schemaFile: string;
}
