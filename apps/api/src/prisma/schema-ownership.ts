import { isModuleId } from '@vita/contracts';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/**
 * Schema ownership for the Prisma folder.
 *
 * Ownership is the file name. `core.prisma`, `core-<kebab>.prisma`,
 * `reference-data.prisma`, and `nutrition.prisma` belong to Vita Core.
 * `<moduleId>.prisma` belongs to that module. The rules are documented in
 * docs/DATA_MODEL.md sections 4.1 and 4.2.
 */

export const SCHEMA_DIR = 'apps/api/prisma/schema';
export const MIGRATIONS_DIR = 'apps/api/prisma/migrations';
export const PRISMA_CONFIG = 'apps/api/prisma.config.ts';
export const CORE_OWNER = 'core';
export const LEGACY_SCHEMA_PATH = 'apps/api/prisma/schema.prisma';

const OFFICIAL_SCHEMA_FILE = /^apps\/api\/prisma\/schema\/[^/]+\.prisma$/;
const CORE_FILE_NAME = /^core(?:-[a-z0-9]+)+$/;
const CORE_OWNED_SCHEMA_FILES = new Set([
  'core.prisma',
  'reference-data.prisma',
  'nutrition.prisma',
]);
const SCALAR_TYPES = new Set([
  'String',
  'Boolean',
  'Int',
  'BigInt',
  'Float',
  'Decimal',
  'DateTime',
  'Json',
  'Bytes',
  'Unsupported',
]);
const BLOCK_KINDS = new Set([
  'model',
  'enum',
  'generator',
  'datasource',
  'type',
]);
const SKIP_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  '.next',
  'coverage',
  '.turbo',
  '.git',
  'out',
  'build',
  '.pnpm-store',
  'generated',
]);
const PLATFORM_PACKAGES = new Set([
  'contracts',
  'core',
  'types',
  'ui',
  'units',
]);
const CORE_PLATFORM_PREFIXES = [
  'apps/api/src/',
  'apps/api/test/',
  'packages/contracts/',
  'packages/core/',
  'packages/types/',
  'packages/ui/',
  'packages/units/',
];

export type OwnershipViolationCode =
  | 'duplicate-declaration'
  | 'cross-owner-relation'
  | 'second-schema-path'
  | 'second-migration-directory'
  | 'invalid-schema-file'
  | 'schema-config-outside-core'
  | 'unowned-schema-edit'
  | 'unresolved-type'
  | 'unparseable-schema'
  | 'unreadable-schema';

export interface OwnershipViolation {
  code: OwnershipViolationCode;
  message: string;
}

export interface SchemaSource {
  /** Repository-relative path using `/` separators. */
  path: string;
  contents: string;
}

export interface SchemaFileEdit {
  path: string;
  /** Null when the diff adds the file. */
  before: string | null;
  /** Null when the diff deletes the file. */
  after: string | null;
}

export interface SchemaChange {
  changedPaths: readonly string[];
  schemaFiles: readonly SchemaFileEdit[];
}

interface FieldShape {
  name: string;
  typeName: string;
  list: boolean;
  optional: boolean;
  attributes: string;
}

interface BlockShape {
  kind: 'model' | 'enum' | 'type' | 'generator' | 'datasource';
  name: string;
  fields: FieldShape[];
  blockAttributes: string[];
  values: string[];
  body: string;
}

interface ParsedSchema {
  blocks: BlockShape[];
  errors: string[];
}

export function normalizeRepoPath(path: string): string {
  return path.replaceAll('\\', '/').replace(/^\.\//, '');
}

export function schemaOwnerFromFileName(
  fileName: string,
): { ok: true; owner: string } | { ok: false; message: string } {
  if (!fileName.endsWith('.prisma')) {
    return {
      ok: false,
      message: `Schema file ${fileName} must use the .prisma extension.`,
    };
  }
  const base = fileName.slice(0, -'.prisma'.length);
  if (CORE_OWNED_SCHEMA_FILES.has(fileName) || base === CORE_OWNER) {
    return { ok: true, owner: CORE_OWNER };
  }
  if (base.startsWith('core-')) {
    if (!CORE_FILE_NAME.test(base)) {
      return {
        ok: false,
        message: `Schema file ${fileName} is not a valid Core file. Use core.prisma, core-<kebab>.prisma, reference-data.prisma, or nutrition.prisma.`,
      };
    }
    return { ok: true, owner: CORE_OWNER };
  }
  if (!isModuleId(base)) {
    return {
      ok: false,
      message: `Schema file ${fileName} must be core.prisma, core-<kebab>.prisma, reference-data.prisma, nutrition.prisma, or <moduleId>.prisma. "${base}" is not a module id.`,
    };
  }
  return { ok: true, owner: base };
}

/**
 * Core platform code that may accompany an edit to Core schema models.
 * A module tree plus `core.prisma`, with none of these paths, is a module
 * change editing a file it does not own.
 */
export function isCorePlatformPath(path: string): boolean {
  const normalized = normalizeRepoPath(path);
  return CORE_PLATFORM_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

export function moduleIdFromPath(path: string): string | null {
  const normalized = normalizeRepoPath(path);
  const moduleMatch = /^apps\/api\/modules\/([^/]+)\//.exec(normalized);
  const moduleId = moduleMatch?.[1];
  if (moduleId !== undefined && isModuleId(moduleId)) {
    return moduleId;
  }
  const packageMatch = /^packages\/([^/]+)\//.exec(normalized);
  const packageId = packageMatch?.[1];
  if (
    packageId !== undefined &&
    isModuleId(packageId) &&
    !PLATFORM_PACKAGES.has(packageId)
  ) {
    return packageId;
  }
  return null;
}

export function lintSchemaSources(
  files: readonly SchemaSource[],
): OwnershipViolation[] {
  const violations: OwnershipViolation[] = [];
  const parsed: Array<{
    path: string;
    fileName: string;
    owner: string;
    schema: ParsedSchema;
  }> = [];

  let generatorCount = 0;
  let datasourceCount = 0;
  let sawCoreFile = false;

  for (const file of files) {
    const path = normalizeRepoPath(file.path);
    const fileName = path.slice(path.lastIndexOf('/') + 1);
    const ownerResult = schemaOwnerFromFileName(fileName);
    if (!ownerResult.ok) {
      violations.push({
        code: 'invalid-schema-file',
        message: `${path}: ${ownerResult.message}`,
      });
      continue;
    }
    if (fileName === 'core.prisma') {
      sawCoreFile = true;
    }
    const schema = parseSchema(file.contents);
    for (const error of schema.errors) {
      violations.push({
        code: 'unparseable-schema',
        message: `${path}: ${error}`,
      });
    }
    for (const block of schema.blocks) {
      if (block.kind === 'generator') {
        generatorCount += 1;
        if (fileName !== 'core.prisma') {
          violations.push({
            code: 'schema-config-outside-core',
            message: `${path}: generator "${block.name}" must live in core.prisma. Module files do not declare a generator.`,
          });
        }
      }
      if (block.kind === 'datasource') {
        datasourceCount += 1;
        if (fileName !== 'core.prisma') {
          violations.push({
            code: 'schema-config-outside-core',
            message: `${path}: datasource "${block.name}" must live in core.prisma. Module files do not declare a datasource.`,
          });
        }
      }
    }
    parsed.push({
      path,
      fileName,
      owner: ownerResult.owner,
      schema,
    });
  }

  if (!sawCoreFile) {
    violations.push({
      code: 'invalid-schema-file',
      message: `${SCHEMA_DIR}/core.prisma is required. It holds the generator, the datasource, and Vita Core models.`,
    });
  }
  if (generatorCount !== 1) {
    violations.push({
      code: 'schema-config-outside-core',
      message: `The schema folder must declare exactly one generator block in core.prisma. Found ${generatorCount}.`,
    });
  }
  if (datasourceCount !== 1) {
    violations.push({
      code: 'schema-config-outside-core',
      message: `The schema folder must declare exactly one datasource block in core.prisma. Found ${datasourceCount}.`,
    });
  }

  const models = new Map<string, { path: string; owner: string }>();
  const enums = new Map<string, { path: string; owner: string }>();
  const compositeTypes = new Map<string, { path: string; owner: string }>();

  for (const file of parsed) {
    for (const block of file.schema.blocks) {
      const table =
        block.kind === 'model'
          ? models
          : block.kind === 'enum'
            ? enums
            : block.kind === 'type'
              ? compositeTypes
              : null;
      if (table === null) {
        continue;
      }
      const existing = table.get(block.name);
      if (existing !== undefined) {
        violations.push({
          code: 'duplicate-declaration',
          message: `${file.path} declares ${block.kind} ${block.name}, which ${existing.path} already owns.`,
        });
        continue;
      }
      table.set(block.name, { path: file.path, owner: file.owner });
    }
  }

  for (const file of parsed) {
    for (const block of file.schema.blocks) {
      if (block.kind !== 'model') {
        continue;
      }
      for (const field of block.fields) {
        const relation = classifyField(field, models, enums, compositeTypes);
        if (relation.kind === 'unresolved') {
          violations.push({
            code: 'unresolved-type',
            message: `${file.path}: ${block.name}.${field.name} has type ${field.typeName}, which is not a scalar, enum, composite type, or model in this schema.`,
          });
          continue;
        }
        if (relation.kind === 'relation-on-scalar') {
          violations.push({
            code: 'unresolved-type',
            message: `${file.path}: ${block.name}.${field.name} uses @relation on ${field.typeName}, which is not a model.`,
          });
          continue;
        }
        if (relation.kind === 'relation' && relation.owner !== file.owner) {
          violations.push({
            code: 'cross-owner-relation',
            message: `${file.path}: ${block.name}.${field.name} is a foreign key to ${field.typeName} in ${relation.path}. A relation across owners writes the other owner's table. Store the public id as a scalar instead, and read or write through that owner's service.`,
          });
        }
      }
    }
  }

  return violations;
}

export function lintChange(change: SchemaChange): OwnershipViolation[] {
  const violations: OwnershipViolation[] = [];
  const owners = new Set<string>();

  for (const file of change.schemaFiles) {
    const path = normalizeRepoPath(file.path);
    if (!isOwnedSchemaPath(path)) {
      continue;
    }
    const fileName = path.slice(path.lastIndexOf('/') + 1);
    const owner =
      fileName === 'schema.prisma'
        ? CORE_OWNER
        : ownedOrViolation(fileName, path, violations);
    if (owner === null) {
      continue;
    }
    const before = file.before === null ? null : schemaFingerprint(file.before);
    const after = file.after === null ? null : schemaFingerprint(file.after);
    if (before === after) {
      continue;
    }
    owners.add(owner);
  }

  if (owners.size === 0) {
    return violations;
  }

  const touchedModules = new Set<string>();
  let corePlatform = false;
  for (const rawPath of change.changedPaths) {
    const path = normalizeRepoPath(rawPath);
    const moduleId = moduleIdFromPath(path);
    if (moduleId !== null) {
      touchedModules.add(moduleId);
    }
    if (isCorePlatformPath(path)) {
      corePlatform = true;
    }
  }

  if (owners.size > 1) {
    const names = [...owners].sort((left, right) => left.localeCompare(right));
    if (!(owners.has(CORE_OWNER) && corePlatform)) {
      violations.push({
        code: 'unowned-schema-edit',
        message: `A change may edit models, fields, enums, or indexes for only one schema owner. This change edits ${names.join(', ')}.`,
      });
      return violations;
    }
  }

  const owner = owners.has(CORE_OWNER) ? CORE_OWNER : [...owners][0];
  if (owner === undefined) {
    throw new Error(
      'schema-ownership: expected one schema owner after the size check.',
    );
  }

  if (owner === CORE_OWNER) {
    const modules = [...touchedModules].sort((left, right) =>
      left.localeCompare(right),
    );
    if (modules.length > 0 && !corePlatform) {
      violations.push({
        code: 'unowned-schema-edit',
        message: `This change edits Core schema models and also changes module ${modules.join(', ')} without Core platform code. core.prisma, reference-data.prisma, and nutrition.prisma are Core-only. A module change may edit prisma/schema/<moduleId>.prisma and a migration, not Core models.`,
      });
    }
    return violations;
  }

  const others = [...touchedModules]
    .filter((moduleId) => moduleId !== owner)
    .sort((left, right) => left.localeCompare(right));
  const blocking = others.filter(
    (moduleId) => !eventManifestOnlyChange(change.changedPaths, moduleId),
  );
  if (blocking.length > 0) {
    violations.push({
      code: 'unowned-schema-edit',
      message: `This change edits ${owner}.prisma but also changes module ${blocking.join(', ')}. A module may edit only its own schema file.`,
    });
  }
  return violations;
}

/**
 * Cross-module events are declared on both manifests and wired in the Core
 * event catalog. A schema owner may update the other module's `module.json`
 * when that catalog also changes. Other files in the other module stay closed.
 */
function eventManifestOnlyChange(
  changedPaths: readonly string[],
  moduleId: string,
): boolean {
  const catalogChanged = changedPaths.some((raw) =>
    normalizeRepoPath(raw).startsWith('apps/api/src/events/'),
  );
  if (!catalogChanged) {
    return false;
  }
  const modulePaths = changedPaths
    .map((raw) => normalizeRepoPath(raw))
    .filter((path) => moduleIdFromPath(path) === moduleId);
  return (
    modulePaths.length > 0 &&
    modulePaths.every(
      (path) => path === `apps/api/modules/${moduleId}/module.json`,
    )
  );
}

export function lintRepository(root: string): OwnershipViolation[] {
  const discovered = discoverRepository(root);
  return [
    ...discovered.violations,
    ...lintSchemaSources(discovered.schemaFiles),
  ];
}

export function schemaFingerprint(contents: string): string {
  const parsed = parseSchema(contents);
  if (parsed.errors.length > 0) {
    const stripped = stripComments(contents);
    const body =
      stripped.error === null
        ? normalizeWhitespace(stripped.text)
        : normalizeWhitespace(contents);
    return `unparsed\n${parsed.errors.join('\n')}\n${body}`;
  }
  const lines: string[] = [];
  const blocks = [...parsed.blocks].sort((left, right) => {
    const kind = left.kind.localeCompare(right.kind);
    if (kind !== 0) {
      return kind;
    }
    return left.name.localeCompare(right.name);
  });
  for (const block of blocks) {
    lines.push(`${block.kind} ${block.name}`);
    const fields = [...block.fields].sort((left, right) =>
      left.name.localeCompare(right.name),
    );
    for (const field of fields) {
      const markers = `${field.list ? '[]' : ''}${field.optional ? '?' : ''}`;
      const attributes = field.attributes === '' ? '' : ` ${field.attributes}`;
      lines.push(
        `  field ${field.name} ${field.typeName}${markers}${attributes}`,
      );
    }
    const values = [...block.values].sort((left, right) =>
      left.localeCompare(right),
    );
    for (const value of values) {
      lines.push(`  value ${value}`);
    }
    const attributes = [...block.blockAttributes].sort((left, right) =>
      left.localeCompare(right),
    );
    for (const attribute of attributes) {
      lines.push(`  ${attribute}`);
    }
    if (
      (block.kind === 'generator' || block.kind === 'datasource') &&
      block.body !== ''
    ) {
      lines.push(`  body ${block.body}`);
    }
  }
  return lines.join('\n');
}

function ownedOrViolation(
  fileName: string,
  path: string,
  violations: OwnershipViolation[],
): string | null {
  const ownerResult = schemaOwnerFromFileName(fileName);
  if (!ownerResult.ok) {
    violations.push({
      code: 'invalid-schema-file',
      message: `${path}: ${ownerResult.message}`,
    });
    return null;
  }
  return ownerResult.owner;
}

function isOwnedSchemaPath(path: string): boolean {
  return OFFICIAL_SCHEMA_FILE.test(path) || path === LEGACY_SCHEMA_PATH;
}

function classifyField(
  field: FieldShape,
  models: ReadonlyMap<string, { path: string; owner: string }>,
  enums: ReadonlyMap<string, { path: string; owner: string }>,
  compositeTypes: ReadonlyMap<string, { path: string; owner: string }>,
):
  | { kind: 'scalar' }
  | { kind: 'relation-on-scalar' }
  | { kind: 'relation'; path: string; owner: string }
  | { kind: 'unresolved' } {
  const relationAttribute = /(^|\s)@relation\b/.test(field.attributes);
  if (
    SCALAR_TYPES.has(field.typeName) ||
    enums.has(field.typeName) ||
    compositeTypes.has(field.typeName)
  ) {
    return relationAttribute
      ? { kind: 'relation-on-scalar' }
      : { kind: 'scalar' };
  }
  const model = models.get(field.typeName);
  if (model === undefined) {
    return { kind: 'unresolved' };
  }
  return { kind: 'relation', path: model.path, owner: model.owner };
}

interface DiscoveredRepository {
  violations: OwnershipViolation[];
  schemaFiles: SchemaSource[];
}

function discoverRepository(root: string): DiscoveredRepository {
  const violations: OwnershipViolation[] = [];
  const schemaFiles: SchemaSource[] = [];
  const migrationDirs = new Set<string>();
  const configPaths: string[] = [];

  walk(root, root, (absolutePath, repoPath) => {
    const baseName = repoPath.slice(repoPath.lastIndexOf('/') + 1);
    if (baseName.endsWith('.prisma')) {
      const contents = readText(absolutePath, repoPath, violations);
      if (contents === null) {
        return;
      }
      schemaFiles.push({ path: repoPath, contents });
      if (!OFFICIAL_SCHEMA_FILE.test(repoPath)) {
        violations.push({
          code: 'second-schema-path',
          message: `${repoPath} is a Prisma schema file outside ${SCHEMA_DIR}/. The only schema path is that folder, configured in ${PRISMA_CONFIG}.`,
        });
      }
      return;
    }

    const migrationDir = migrationDirectory(repoPath);
    if (migrationDir !== null) {
      migrationDirs.add(migrationDir);
    }

    if (isPrismaConfigName(baseName)) {
      configPaths.push(repoPath);
      const contents = readText(absolutePath, repoPath, violations);
      if (contents !== null) {
        violations.push(...lintPrismaConfig(repoPath, contents));
      }
      return;
    }

    if (isToolingFile(repoPath) && !isPrismaConfigName(baseName)) {
      const contents = readText(absolutePath, repoPath, violations);
      if (contents !== null) {
        violations.push(...lintToolingReference(repoPath, contents));
      }
    }
  });

  for (const directory of migrationDirs) {
    if (directory !== MIGRATIONS_DIR) {
      violations.push({
        code: 'second-migration-directory',
        message: `${directory} is a second Prisma migration directory. Migrations belong only in ${MIGRATIONS_DIR}, applied by the Core runner.`,
      });
    }
  }

  if (configPaths.length === 0) {
    violations.push({
      code: 'second-schema-path',
      message: `${PRISMA_CONFIG} is missing. It must set schema to prisma/schema and migrations to prisma/migrations.`,
    });
  }
  for (const configPath of configPaths) {
    if (configPath !== PRISMA_CONFIG) {
      violations.push({
        code: 'second-schema-path',
        message: `${configPath} is a second Prisma config. The only config is ${PRISMA_CONFIG}.`,
      });
    }
  }

  return { violations, schemaFiles };
}

function lintPrismaConfig(
  path: string,
  contents: string,
): OwnershipViolation[] {
  const violations: OwnershipViolation[] = [];
  const schemaValues = readConfigStrings(contents, 'schema');
  const migrationValues = readMigrationPaths(contents);
  if (schemaValues === null) {
    violations.push({
      code: 'second-schema-path',
      message: `${path} must set schema to the string "prisma/schema". A computed schema path is not allowed.`,
    });
  } else if (
    schemaValues.length !== 1 ||
    !isSchemaFolderValue(schemaValues[0] ?? '')
  ) {
    violations.push({
      code: 'second-schema-path',
      message: `${path} must set schema to "prisma/schema" so every owner's file is loaded. Found ${schemaValues.map((value) => JSON.stringify(value)).join(', ') || 'no schema path'}.`,
    });
  }
  if (migrationValues === null) {
    violations.push({
      code: 'second-migration-directory',
      message: `${path} must set migrations.path to the string "prisma/migrations". A computed migrations path is not allowed.`,
    });
  } else if (
    migrationValues.length !== 1 ||
    !isMigrationsValue(migrationValues[0] ?? '')
  ) {
    violations.push({
      code: 'second-migration-directory',
      message: `${path} must set migrations.path to "prisma/migrations". Found ${migrationValues.map((value) => JSON.stringify(value)).join(', ') || 'no migrations path'}.`,
    });
  }
  return violations;
}

function lintToolingReference(
  path: string,
  contents: string,
): OwnershipViolation[] {
  const violations: OwnershipViolation[] = [];
  if (contents.includes('schema.prisma')) {
    violations.push({
      code: 'second-schema-path',
      message: `${path} references schema.prisma. Point tooling at the schema folder prisma/schema through ${PRISMA_CONFIG}.`,
    });
  }
  if (/--schema\b/.test(contents)) {
    violations.push({
      code: 'second-schema-path',
      message: `${path} passes --schema. The schema path lives only in ${PRISMA_CONFIG}.`,
    });
  }
  return violations;
}

function isSchemaFolderValue(value: string): boolean {
  return value === 'prisma/schema' || value === './prisma/schema';
}

function isMigrationsValue(value: string): boolean {
  return value === 'prisma/migrations' || value === './prisma/migrations';
}

function readConfigStrings(contents: string, key: string): string[] | null {
  const pattern = new RegExp(`\\b${key}\\s*:\\s*([^\\n,]+)`, 'g');
  const values: string[] = [];
  for (const match of contents.matchAll(pattern)) {
    const raw = match[1]?.trim();
    if (raw === undefined) {
      return null;
    }
    const literal = /^['"]([^'"]+)['"]$/.exec(raw);
    if (literal?.[1] === undefined) {
      return null;
    }
    values.push(literal[1]);
  }
  return values;
}

function readMigrationPaths(contents: string): string[] | null {
  const block = /migrations\s*:\s*\{([^}]*)\}/g;
  const values: string[] = [];
  const matches = [...contents.matchAll(block)];
  if (matches.length === 0) {
    return values;
  }
  for (const match of matches) {
    const body = match[1] ?? '';
    const nested = readConfigStrings(body, 'path');
    if (nested === null) {
      return null;
    }
    values.push(...nested);
  }
  return values;
}

function migrationDirectory(repoPath: string): string | null {
  if (repoPath.endsWith('/migration_lock.toml')) {
    return repoPath.slice(0, -'/migration_lock.toml'.length);
  }
  if (!repoPath.endsWith('/migration.sql')) {
    return null;
  }
  const parts = repoPath.split('/');
  const index = parts.lastIndexOf('migrations');
  if (index < 0) {
    return null;
  }
  return parts.slice(0, index + 1).join('/');
}

function isPrismaConfigName(baseName: string): boolean {
  return (
    baseName === 'prisma.config.ts' ||
    baseName === 'prisma.config.js' ||
    baseName === 'prisma.config.mjs' ||
    baseName === 'prisma.config.cjs'
  );
}

function isToolingFile(repoPath: string): boolean {
  if (repoPath.endsWith('/package.json') || repoPath === 'package.json') {
    return true;
  }
  if (
    repoPath.startsWith('.github/workflows/') &&
    (repoPath.endsWith('.yml') || repoPath.endsWith('.yaml'))
  ) {
    return true;
  }
  if (
    (repoPath.startsWith('scripts/') || repoPath.startsWith('docker/')) &&
    (repoPath.endsWith('.sh') ||
      repoPath.endsWith('.mjs') ||
      repoPath.endsWith('.js'))
  ) {
    return true;
  }
  const baseName = repoPath.slice(repoPath.lastIndexOf('/') + 1);
  return baseName === 'Dockerfile' || baseName.startsWith('Dockerfile.');
}

function readText(
  absolutePath: string,
  repoPath: string,
  violations: OwnershipViolation[],
): string | null {
  try {
    return readFileSync(absolutePath, 'utf8');
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    violations.push({
      code: 'unreadable-schema',
      message: `Could not read ${repoPath}: ${detail}`,
    });
    return null;
  }
}

function walk(
  root: string,
  directory: string,
  visit: (absolutePath: string, repoPath: string) => void,
): void {
  let entries;
  try {
    entries = readdirSync(directory, { withFileTypes: true });
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `schema-ownership: cannot read directory ${directory}: ${detail}`,
      { cause: error },
    );
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) {
      continue;
    }
    if (entry.isDirectory()) {
      if (SKIP_DIRECTORIES.has(entry.name)) {
        continue;
      }
      walk(root, join(directory, entry.name), visit);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const absolutePath = join(directory, entry.name);
    const repoPath = relative(root, absolutePath).split(sep).join('/');
    if (repoPath.startsWith('apps/api/src/generated/')) {
      continue;
    }
    visit(absolutePath, repoPath);
  }
}

function parseSchema(contents: string): ParsedSchema {
  const stripped = stripComments(contents);
  if (stripped.error !== null) {
    return { blocks: [], errors: [stripped.error] };
  }
  const text = stripped.text;
  const blocks: BlockShape[] = [];
  const errors: string[] = [];
  let index = 0;
  while (index < text.length) {
    while (index < text.length && /\s/.test(text[index] ?? '')) {
      index += 1;
    }
    if (index >= text.length) {
      break;
    }
    const keyword = readIdentifier(text, index);
    if (keyword === null || !BLOCK_KINDS.has(keyword.value)) {
      errors.push(
        `Unexpected content at "${preview(text, index)}". Expected model, enum, type, generator, or datasource.`,
      );
      break;
    }
    index = keyword.end;
    while (index < text.length && /\s/.test(text[index] ?? '')) {
      index += 1;
    }
    const name = readIdentifier(text, index);
    if (name === null) {
      errors.push(`${keyword.value} block is missing a name.`);
      break;
    }
    index = name.end;
    while (index < text.length && /\s/.test(text[index] ?? '')) {
      index += 1;
    }
    if (text[index] !== '{') {
      errors.push(`${keyword.value} ${name.value} is missing "{".`);
      break;
    }
    const body = readBraceBody(text, index);
    if (body.error !== null) {
      errors.push(`${keyword.value} ${name.value}: ${body.error}`);
      break;
    }
    index = body.end;
    const kind = keyword.value as BlockShape['kind'];
    const parsedBody = parseBlockBody(kind, body.text);
    errors.push(
      ...parsedBody.errors.map((error) => `${kind} ${name.value}: ${error}`),
    );
    blocks.push({
      kind,
      name: name.value,
      fields: parsedBody.fields,
      blockAttributes: parsedBody.blockAttributes,
      values: parsedBody.values,
      body: normalizeWhitespace(body.text),
    });
  }
  return { blocks, errors };
}

function parseBlockBody(
  kind: BlockShape['kind'],
  body: string,
): {
  fields: FieldShape[];
  blockAttributes: string[];
  values: string[];
  errors: string[];
} {
  const fields: FieldShape[] = [];
  const blockAttributes: string[] = [];
  const values: string[] = [];
  const errors: string[] = [];
  if (kind === 'generator' || kind === 'datasource') {
    return { fields, blockAttributes, values, errors };
  }
  for (const statement of splitStatements(body)) {
    if (statement.startsWith('@@')) {
      if (kind !== 'model') {
        errors.push(`"${statement}" is only valid on a model.`);
      } else {
        blockAttributes.push(normalizeWhitespace(statement));
      }
      continue;
    }
    if (statement.startsWith('@')) {
      const previous = fields[fields.length - 1];
      if (previous === undefined || kind !== 'model') {
        errors.push(`Attribute "${statement}" is not attached to a field.`);
      } else {
        previous.attributes = normalizeWhitespace(
          `${previous.attributes} ${statement}`,
        );
      }
      continue;
    }
    if (kind === 'enum') {
      if (!/^[A-Za-z_][A-Za-z0-9_]*(\s+@[\s\S]+)?$/.test(statement)) {
        errors.push(`Invalid enum value "${statement}".`);
      } else {
        values.push(normalizeWhitespace(statement));
      }
      continue;
    }
    const field = parseField(statement);
    if (field === null) {
      errors.push(`Invalid field "${statement}".`);
      continue;
    }
    fields.push(field);
  }
  return { fields, blockAttributes, values, errors };
}

function parseField(statement: string): FieldShape | null {
  const match =
    /^([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*)(\(\s*"[\s\S]*?"\s*\))?(\[\])?(\?)?(?:\s+([\s\S]*))?$/.exec(
      statement,
    );
  if (match === null) {
    return null;
  }
  const name = match[1];
  const typeName = match[2];
  if (name === undefined || typeName === undefined) {
    return null;
  }
  return {
    name,
    typeName,
    list: match[4] === '[]',
    optional: match[5] === '?',
    attributes: normalizeWhitespace(match[6] ?? ''),
  };
}

function splitStatements(body: string): string[] {
  const statements: string[] = [];
  let current = '';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (const char of body) {
    if (inString) {
      current += char;
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      current += char;
      continue;
    }
    if (char === '(') {
      depth += 1;
    } else if (char === ')' && depth > 0) {
      depth -= 1;
    }
    if (char === '\n' && depth === 0) {
      const trimmed = current.trim();
      if (trimmed !== '') {
        statements.push(trimmed);
      }
      current = '';
      continue;
    }
    current += char;
  }
  const trimmed = current.trim();
  if (trimmed !== '') {
    statements.push(trimmed);
  }
  return statements;
}

function readIdentifier(
  text: string,
  start: number,
): { value: string; end: number } | null {
  const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(start));
  if (match?.[0] === undefined) {
    return null;
  }
  return { value: match[0], end: start + match[0].length };
}

function readBraceBody(
  text: string,
  openIndex: number,
):
  | { text: string; end: number; error: null }
  | { text: ''; end: number; error: string } {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = openIndex; index < text.length; index += 1) {
    const char = text[index] ?? '';
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (char === '\\') {
        escaped = true;
      } else if (char === '"') {
        inString = false;
      }
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === '{') {
      depth += 1;
      continue;
    }
    if (char === '}') {
      depth -= 1;
      if (depth === 0) {
        return {
          text: text.slice(openIndex + 1, index),
          end: index + 1,
          error: null,
        };
      }
    }
  }
  return { text: '', end: text.length, error: 'is missing the closing "}".' };
}

function stripComments(
  source: string,
): { text: string; error: null } | { text: ''; error: string } {
  const text = source.replaceAll('\r\n', '\n');
  let out = '';
  let index = 0;
  while (index < text.length) {
    const char = text[index] ?? '';
    const next = text[index + 1];
    if (char === '"') {
      const literal = readString(text, index);
      if (literal.error !== null) {
        return { text: '', error: literal.error };
      }
      out += literal.value;
      index = literal.end;
      continue;
    }
    if (char === '/' && next === '/') {
      const newline = text.indexOf('\n', index);
      if (newline === -1) {
        break;
      }
      out += '\n';
      index = newline + 1;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = text.indexOf('*/', index + 2);
      if (end === -1) {
        return { text: '', error: 'Unterminated block comment.' };
      }
      out += ' ';
      index = end + 2;
      continue;
    }
    out += char;
    index += 1;
  }
  return { text: out, error: null };
}

function readString(
  text: string,
  start: number,
):
  | { value: string; end: number; error: null }
  | { value: ''; end: number; error: string } {
  let value = '"';
  let index = start + 1;
  while (index < text.length) {
    const char = text[index] ?? '';
    value += char;
    if (char === '\\') {
      index += 1;
      if (index >= text.length) {
        break;
      }
      value += text[index] ?? '';
      index += 1;
      continue;
    }
    if (char === '"') {
      return { value, end: index + 1, error: null };
    }
    index += 1;
  }
  return { value: '', end: text.length, error: 'Unterminated string.' };
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function preview(text: string, index: number): string {
  return text
    .slice(index, index + 40)
    .replace(/\s+/g, ' ')
    .trim();
}
