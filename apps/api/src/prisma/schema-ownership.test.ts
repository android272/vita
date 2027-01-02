import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parseOwnershipArgs } from './schema-ownership-cli.js';
import { collectSchemaChange } from './schema-ownership-git.js';
import {
  lintChange,
  lintRepository,
  lintSchemaSources,
  schemaFingerprint,
  type OwnershipViolation,
  type OwnershipViolationCode,
  type SchemaChange,
  type SchemaSource,
} from './schema-ownership.js';

const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const roots: string[] = [];

afterEach(() => {
  for (const root of roots) {
    rmSync(root, { recursive: true, force: true });
  }
  roots.length = 0;
});

const generator = `generator client {
  provider = "prisma-client"
  output   = "../../src/generated/prisma"
}

datasource db {
  provider = "postgresql"
}
`;

function coreFile(userField = ''): string {
  const extra = userField === '' ? '' : `\n  ${userField}`;
  return `${generator}
model User {
  id    String @id
  email String @unique${extra}
}
`;
}

function configFile(schema = 'prisma/schema'): string {
  return `export default {
  schema: '${schema}',
  migrations: {
    path: 'prisma/migrations',
  },
};
`;
}

function validFiles(): Record<string, string> {
  return {
    'apps/api/prisma.config.ts': configFile(),
    'apps/api/prisma/schema/core.prisma': coreFile(),
    'apps/api/prisma/migrations/migration_lock.toml':
      'provider = "postgresql"\n',
    'apps/api/prisma/migrations/20260101000000_init/migration.sql':
      'SELECT 1;\n',
  };
}

function writeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'vita-schema-ownership-'));
  roots.push(root);
  for (const [path, contents] of Object.entries(files)) {
    const absolute = join(root, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, contents);
  }
  return root;
}

function expectViolation(
  violations: readonly OwnershipViolation[],
  code: OwnershipViolationCode,
  text: string,
): void {
  const match = violations.find(
    (violation) => violation.code === code && violation.message.includes(text),
  );
  expect(
    match,
    violations.map((violation) => violation.message).join('\n'),
  ).toBeDefined();
}

describe('schema folder layout', () => {
  it('accepts Core models, a module file, and the single migration directory', () => {
    const files = validFiles();
    files['apps/api/prisma/schema/recipes.prisma'] = `model Recipe {
  id     String  @id
  foodId String? @db.Uuid
}
`;
    const violations = lintRepository(writeRepo(files));
    expect(violations).toEqual([]);
  });

  it('accepts the committed Vita schema', () => {
    expect(lintRepository(repoRoot)).toEqual([]);
  });

  it('rejects a second schema file outside the folder', () => {
    const files = validFiles();
    files['packages/recipes/schema.prisma'] =
      'model Secret { id String @id }\n';
    const violations = lintRepository(writeRepo(files));
    expectViolation(
      violations,
      'second-schema-path',
      'packages/recipes/schema.prisma',
    );
  });

  it('rejects the legacy single schema path', () => {
    const files = validFiles();
    files['apps/api/prisma/schema.prisma'] = coreFile();
    const violations = lintRepository(writeRepo(files));
    expectViolation(
      violations,
      'second-schema-path',
      'apps/api/prisma/schema.prisma',
    );
  });

  it('rejects a Prisma config that points at a file instead of the folder', () => {
    const files = validFiles();
    files['apps/api/prisma.config.ts'] = configFile('prisma/schema.prisma');
    const violations = lintRepository(writeRepo(files));
    expectViolation(violations, 'second-schema-path', 'prisma/schema');
  });

  it('rejects a second migration directory', () => {
    const files = validFiles();
    files[
      'apps/api/modules/pantry/prisma/migrations/20260102000000_pantry/migration.sql'
    ] = 'SELECT 1;\n';
    const violations = lintRepository(writeRepo(files));
    expectViolation(
      violations,
      'second-migration-directory',
      'apps/api/modules/pantry/prisma/migrations',
    );
  });

  it('rejects --schema in tooling', () => {
    const files = validFiles();
    files['scripts/generate.sh'] =
      'prisma generate --schema prisma/custom.prisma\n';
    const violations = lintRepository(writeRepo(files));
    expectViolation(violations, 'second-schema-path', 'scripts/generate.sh');
  });

  it('accepts the pnpm separator in front of --base', () => {
    expect(parseOwnershipArgs(['--', '--base', 'origin/main'])).toBe(
      'origin/main',
    );
    expect(parseOwnershipArgs([])).toBeNull();
    expect(() => parseOwnershipArgs(['--base'])).toThrow(/requires a git ref/);
    expect(() => parseOwnershipArgs(['--nope'])).toThrow(/unknown argument/);
  });

  it('requires CI to run the ownership lint against the base ref', () => {
    const workflow = readFileSync(
      join(repoRoot, '.github/workflows/ci.yml'),
      'utf8',
    );
    expect(workflow).toContain('schema:ownership');
    expect(workflow).toContain('--base');
    expect(workflow).toContain('github.base_ref');
  });
});

describe('declarations and foreign keys', () => {
  it('parses the committed Core schema files', () => {
    const schemaDir = join(repoRoot, 'apps/api/prisma/schema');
    const files = [
      'core.prisma',
      'reference-data.prisma',
      'nutrition.prisma',
    ].map((fileName) => ({
      path: `apps/api/prisma/schema/${fileName}`,
      contents: readFileSync(join(schemaDir, fileName), 'utf8'),
    }));
    expect(lintSchemaSources(files)).toEqual([]);
  });

  it('rejects a model declared in two files', () => {
    const violations = lintSchemaSources([
      source(
        'core.prisma',
        `${coreFile()}\nmodel Food {\n  id String @id\n}\n`,
      ),
      source('recipes.prisma', 'model Food {\n  id String @id\n}\n'),
    ]);
    expectViolation(violations, 'duplicate-declaration', 'model Food');
  });

  it('rejects a duplicated enum', () => {
    const violations = lintSchemaSources([
      source(
        'core.prisma',
        `${generator}\nenum UnitSystem {\n  METRIC\n  IMPERIAL\n}\n`,
      ),
      source('recipes.prisma', 'enum UnitSystem {\n  METRIC\n  IMPERIAL\n}\n'),
    ]);
    expectViolation(violations, 'duplicate-declaration', 'enum UnitSystem');
  });

  it('rejects a foreign key whose target is another owner', () => {
    const violations = lintSchemaSources([
      source('core.prisma', coreFile()),
      source('pantry.prisma', 'model PantryItem {\n  id String @id\n}\n'),
      source(
        'shopping.prisma',
        `model ShoppingItem {
  id           String     @id
  pantryItemId String
  pantryItem   PantryItem @relation(fields: [pantryItemId], references: [id])
}
`,
      ),
    ]);
    expectViolation(
      violations,
      'cross-owner-relation',
      'ShoppingItem.pantryItem',
    );
    expectViolation(violations, 'cross-owner-relation', 'pantry.prisma');
  });

  it('allows a scalar public id and a same-owner relation', () => {
    const violations = lintSchemaSources([
      source(
        'core.prisma',
        `${coreFile(`posts Post[]`)}
model Post {
  id     String @id
  userId String
  user   User   @relation(fields: [userId], references: [id])
}
`,
      ),
      source(
        'recipes.prisma',
        `model Recipe {
  id     String  @id
  foodId String? @db.Uuid
}
`,
      ),
    ]);
    expect(violations).toEqual([]);
  });

  it('allows a Core model split into core-food.prisma to relate to core.prisma', () => {
    const violations = lintSchemaSources([
      source('core.prisma', coreFile('foods Food[]')),
      source(
        'core-food.prisma',
        `model Food {
  id     String @id
  userId String
  user   User   @relation(fields: [userId], references: [id])
}
`,
      ),
    ]);
    expect(violations).toEqual([]);
  });

  it('treats reference-data.prisma and nutrition.prisma as Core files', () => {
    const violations = lintSchemaSources([
      source('core.prisma', coreFile('entities ReferenceEntity[]')),
      source(
        'reference-data.prisma',
        `model ReferenceEntity {
  id     String @id
  userId String
  user   User   @relation(fields: [userId], references: [id])
}
`,
      ),
      source(
        'nutrition.prisma',
        `model FoodProfile {
  entityId String          @id
  entity   ReferenceEntity @relation(fields: [entityId], references: [id])
}
`,
      ),
    ]);
    expect(violations).toEqual([]);
  });

  it('rejects a module foreign key to a Core reference-data model', () => {
    const violations = lintSchemaSources([
      source('core.prisma', coreFile()),
      source(
        'reference-data.prisma',
        'model ReferenceEntity {\n  id String @id\n}\n',
      ),
      source(
        'recipes.prisma',
        `model Recipe {
  id       String          @id
  entityId String
  entity   ReferenceEntity @relation(fields: [entityId], references: [id])
}
`,
      ),
    ]);
    expectViolation(violations, 'cross-owner-relation', 'Recipe.entity');
  });

  it('allows a module to use a Core enum', () => {
    const violations = lintSchemaSources([
      source(
        'core.prisma',
        `${generator}\nenum UnitSystem {\n  METRIC\n}\nmodel User {\n  id String @id\n}\n`,
      ),
      source(
        'recipes.prisma',
        'model Recipe {\n  id String @id\n  system UnitSystem\n}\n',
      ),
    ]);
    expect(violations).toEqual([]);
  });

  it('rejects a generator outside core.prisma', () => {
    const violations = lintSchemaSources([
      source('core.prisma', coreFile()),
      source(
        'recipes.prisma',
        `${generator}\nmodel Recipe {\n  id String @id\n}\n`,
      ),
    ]);
    expectViolation(violations, 'schema-config-outside-core', 'recipes.prisma');
  });

  it('reports an unparseable schema instead of ignoring it', () => {
    const violations = lintSchemaSources([
      source('core.prisma', 'model User {\n  id String @id\n'),
    ]);
    expectViolation(violations, 'unparseable-schema', 'closing');
  });
});

describe('change ownership', () => {
  it('accepts a Core change that also updates a module manifest', () => {
    const violations = lintChange(
      change({
        paths: [
          'apps/api/src/repository/user.repository.ts',
          'apps/api/modules/recipes/module.json',
          'apps/api/prisma/schema/core.prisma',
          'apps/api/prisma/migrations/20260102000000_user/migration.sql',
        ],
        schema: {
          path: 'apps/api/prisma/schema/core.prisma',
          before: coreFile(),
          after: coreFile('displayName String'),
        },
      }),
    );
    expect(violations).toEqual([]);
  });

  it('accepts a Core platform change that also adds attribution columns on module tables', () => {
    const violations = lintChange({
      changedPaths: [
        'apps/api/src/repository/user.repository.ts',
        'apps/api/prisma/schema/core.prisma',
        'apps/api/prisma/schema/recipes.prisma',
        'apps/api/prisma/migrations/20260102000000_attribution/migration.sql',
      ],
      schemaFiles: [
        {
          path: 'apps/api/prisma/schema/core.prisma',
          before: coreFile(),
          after: coreFile('displayName String'),
        },
        {
          path: 'apps/api/prisma/schema/recipes.prisma',
          before: 'model Recipe {\n  id String @id\n}\n',
          after: 'model Recipe {\n  id String @id\n  updatedById String?\n}\n',
        },
      ],
    });
    expect(violations).toEqual([]);
  });

  it('rejects a Core schema change plus a module schema change without Core platform code', () => {
    const violations = lintChange({
      changedPaths: [
        'apps/api/modules/recipes/module.json',
        'apps/api/prisma/schema/core.prisma',
        'apps/api/prisma/schema/recipes.prisma',
      ],
      schemaFiles: [
        {
          path: 'apps/api/prisma/schema/core.prisma',
          before: coreFile(),
          after: coreFile('displayName String'),
        },
        {
          path: 'apps/api/prisma/schema/recipes.prisma',
          before: 'model Recipe {\n  id String @id\n}\n',
          after: 'model Recipe {\n  id String @id\n  updatedById String?\n}\n',
        },
      ],
    });
    expectViolation(violations, 'unowned-schema-edit', 'core, recipes');
  });

  it('accepts a module change to its own file, a migration, and API wiring', () => {
    const before = 'model Recipe {\n  id String @id\n}\n';
    const after = 'model Recipe {\n  id String @id\n  title String\n}\n';
    const violations = lintChange(
      change({
        paths: [
          'apps/api/modules/recipes/module.json',
          'apps/api/src/app.module.ts',
          'apps/api/prisma/schema/recipes.prisma',
          'apps/api/prisma/migrations/20260102000000_recipe/migration.sql',
        ],
        schema: {
          path: 'apps/api/prisma/schema/recipes.prisma',
          before,
          after,
        },
      }),
    );
    expect(violations).toEqual([]);
  });

  it('rejects a module change that edits Core models', () => {
    const violations = lintChange(
      change({
        paths: [
          'apps/api/modules/recipes/module.json',
          'apps/api/prisma/schema/core.prisma',
          'apps/api/prisma/migrations/20260102000000_user/migration.sql',
        ],
        schema: {
          path: 'apps/api/prisma/schema/core.prisma',
          before: coreFile(),
          after: coreFile('displayName String'),
        },
      }),
    );
    expectViolation(violations, 'unowned-schema-edit', 'Core schema');
  });

  it('rejects a recipes change that edits pantry.prisma', () => {
    const violations = lintChange(
      change({
        paths: [
          'apps/api/modules/recipes/service.ts',
          'apps/api/prisma/schema/pantry.prisma',
        ],
        schema: {
          path: 'apps/api/prisma/schema/pantry.prisma',
          before: 'model PantryItem {\n  id String @id\n}\n',
          after: 'model PantryItem {\n  id String @id\n  @@index([id])\n}\n',
        },
      }),
    );
    expectViolation(violations, 'unowned-schema-edit', 'pantry.prisma');
  });

  it('accepts a pantry schema change that also updates the shopping event manifest', () => {
    const violations = lintChange(
      change({
        paths: [
          'apps/api/modules/pantry/module.json',
          'apps/api/modules/shopping/module.json',
          'apps/api/src/events/event-catalog.ts',
          'apps/api/prisma/schema/pantry.prisma',
          'apps/api/prisma/migrations/20260102000000_pantry_restock/migration.sql',
        ],
        schema: {
          path: 'apps/api/prisma/schema/pantry.prisma',
          before: 'model PantryItem {\n  id String @id\n}\n',
          after:
            'model PantryItem {\n  id String @id\n}\nmodel PantryRestockEvent {\n  id String @id\n}\n',
        },
      }),
    );
    expect(violations).toEqual([]);
  });

  it('rejects a pantry schema change that edits shopping module code', () => {
    const violations = lintChange(
      change({
        paths: [
          'apps/api/modules/shopping/service.ts',
          'apps/api/src/events/event-catalog.ts',
          'apps/api/prisma/schema/pantry.prisma',
        ],
        schema: {
          path: 'apps/api/prisma/schema/pantry.prisma',
          before: 'model PantryItem {\n  id String @id\n}\n',
          after: 'model PantryItem {\n  id String @id\n  @@index([id])\n}\n',
        },
      }),
    );
    expectViolation(violations, 'unowned-schema-edit', 'shopping');
  });

  it('rejects a change that edits two module owners', () => {
    const violations = lintChange({
      changedPaths: [
        'apps/api/src/app.module.ts',
        'apps/api/prisma/schema/recipes.prisma',
        'apps/api/prisma/schema/pantry.prisma',
      ],
      schemaFiles: [
        {
          path: 'apps/api/prisma/schema/recipes.prisma',
          before: 'model Recipe {\n  id String @id\n}\n',
          after: 'model Recipe {\n  id String @id\n  title String\n}\n',
        },
        {
          path: 'apps/api/prisma/schema/pantry.prisma',
          before: 'model PantryItem {\n  id String @id\n}\n',
          after: 'model PantryItem {\n  id String @id\n  @@index([id])\n}\n',
        },
      ],
    });
    expectViolation(violations, 'unowned-schema-edit', 'pantry');
    expectViolation(violations, 'unowned-schema-edit', 'recipes');
  });

  it('ignores comments and field order', () => {
    const before = `${generator}\nmodel Note {\n  id String @id\n  label String\n}\n`;
    const after = `${generator}\n// note owner\nmodel Note {\n  label String\n  id String @id\n}\n`;
    expect(schemaFingerprint(before)).toBe(schemaFingerprint(after));
    const violations = lintChange(
      change({
        paths: [
          'apps/api/modules/recipes/module.json',
          'apps/api/prisma/schema/core.prisma',
        ],
        schema: {
          path: 'apps/api/prisma/schema/core.prisma',
          before,
          after,
        },
      }),
    );
    expect(violations).toEqual([]);
  });

  it('reads a git diff that edits another owner and one that stays in its file', () => {
    const root = writeRepo(validFiles());
    git(root, ['init', '-b', 'main']);
    git(root, ['config', 'user.email', 'ownership-lint@example.com']);
    git(root, ['config', 'user.name', 'Ownership Lint']);
    git(root, ['config', 'commit.gpgsign', 'false']);
    git(root, ['add', '-A']);
    git(root, ['commit', '-m', 'base']);

    const corePath = join(root, 'apps/api/prisma/schema/core.prisma');
    writeFileSync(corePath, coreFile('displayName String'));
    const modulePath = join(root, 'apps/api/modules/recipes/module.json');
    mkdirSync(dirname(modulePath), { recursive: true });
    writeFileSync(modulePath, '{}\n');

    const rejected = lintChange(collectSchemaChange(root, 'HEAD'));
    expectViolation(rejected, 'unowned-schema-edit', 'Core schema');

    writeFileSync(corePath, coreFile());
    const recipeSchema = join(root, 'apps/api/prisma/schema/recipes.prisma');
    writeFileSync(
      recipeSchema,
      'model Recipe {\n  id String @id\n  foodId String?\n}\n',
    );
    const allowed = lintChange(collectSchemaChange(root, 'HEAD'));
    expect(allowed).toEqual([]);
  });
});

function source(fileName: string, contents: string): SchemaSource {
  return {
    path: `apps/api/prisma/schema/${fileName}`,
    contents,
  };
}

function change(input: {
  paths: string[];
  schema: { path: string; before: string; after: string };
}): SchemaChange {
  return {
    changedPaths: input.paths,
    schemaFiles: [input.schema],
  };
}

function git(root: string, args: string[]): void {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
  });
  if (result.error) {
    throw result.error;
  }
  if ((result.status ?? 1) !== 0) {
    throw new Error(
      `git ${args.join(' ')} failed: ${(result.stderr || result.stdout).trim()}`,
    );
  }
}
