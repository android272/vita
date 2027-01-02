import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { isNutritionImportSource } from '@vita/types';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaModule } from '../prisma/prisma.module.js';
import {
  NutritionImportRunError,
  NutritionIngestionError,
} from './nutrition-ingestion.error.js';
import { NutritionModule } from './nutrition.module.js';
import {
  ReferenceImportCoreService,
  type ReferenceImportProgress,
} from '../reference-data/pipeline/reference-import-core.service.js';
import { formatReferenceProgressCounters } from '../reference-data/pipeline/reference-import-progress.js';
import { CnfBulkImportService } from './cnf/cnf-bulk-import.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';

const USAGE = `Usage:
  nutrition-import import --source <source> --path <zip-or-directory> --dataset-version <label> [--include-branded] [--keep-staging] [--encoding <utf-8|windows-1252>]
  nutrition-import resume --import <uuid> --path <file-or-directory> [--source <source>]
  nutrition-import prune [--source <source>] [--import <uuid>]
  nutrition-import report --import <uuid>

Reads a local nutrition dataset and runs the shared import core.
--source is a NutritionImportSource value such as USDA_FDC or CNF.
CNF also accepts --source cnf. Staging rows are deleted after a successful or
failed translation unless --keep-staging is set. prune deletes staging that was
kept or left behind. Omit --source on prune to purge every registered source.
The NutritionImport audit row stays. This command does not download files.
`;

export type NutritionImportCli =
  | {
      command: 'import';
      source: string;
      path: string;
      datasetVersion: string;
      includeBranded: boolean;
      keepStaging: boolean;
      encoding: string | null;
    }
  | {
      command: 'resume';
      source: string | null;
      path: string;
      importId: string;
    }
  | {
      command: 'prune';
      source: string | null;
      importId: string | null;
    }
  | {
      command: 'report';
      importId: string;
    };

export class NutritionImportCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NutritionImportCliError';
  }
}

export function parseNutritionImportCli(
  argv: readonly string[],
): NutritionImportCli {
  const args = argv.filter((argument) => argument !== '--');
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    throw new NutritionImportCliError(USAGE.trimEnd());
  }
  const command = args[0];
  if (
    command !== 'import' &&
    command !== 'resume' &&
    command !== 'prune' &&
    command !== 'report'
  ) {
    throw new NutritionImportCliError(
      `Unknown nutrition import command "${command}".\n${USAGE.trimEnd()}`,
    );
  }
  const flags = readFlags(args.slice(1));
  if (command === 'report') {
    rejectUnexpected(flags, ['import']);
    if (flags.import === undefined || flags.import.trim() === '') {
      throw new NutritionImportCliError(
        'Nutrition import report requires --import <uuid>.',
      );
    }
    return { command: 'report', importId: flags.import };
  }
  if (command === 'resume') {
    rejectUnexpected(flags, ['import', 'path', 'source']);
    if (flags.import === undefined || flags.import.trim() === '') {
      throw new NutritionImportCliError(
        'Nutrition import resume requires --import <uuid>.',
      );
    }
    if (flags.path === undefined || flags.path.trim() === '') {
      throw new NutritionImportCliError(
        'Nutrition import resume requires --path <file-or-directory>.',
      );
    }
    const source = flags.source ?? null;
    const normalized = source === null ? null : normalizeCliSource(source);
    if (normalized !== null && !isNutritionImportSource(normalized)) {
      throw new NutritionImportCliError(
        `Nutrition import source ${source} is not supported.`,
      );
    }
    return {
      command: 'resume',
      source: normalized,
      path: flags.path,
      importId: flags.import,
    };
  }
  if (command === 'prune') {
    rejectUnexpected(flags, ['import', 'source']);
    const source = flags.source ?? null;
    const normalized = source === null ? null : normalizeCliSource(source);
    if (normalized !== null && !isNutritionImportSource(normalized)) {
      throw new NutritionImportCliError(
        `Nutrition import source ${source} is not supported.`,
      );
    }
    return {
      command: 'prune',
      source: normalized,
      importId: flags.import ?? null,
    };
  }
  rejectUnexpected(flags, [
    'source',
    'path',
    'dataset-version',
    'include-branded',
    'keep-staging',
    'encoding',
  ]);
  const source = flags.source;
  const path = flags.path;
  const datasetVersion = flags['dataset-version'];
  if (source === undefined || source.trim() === '') {
    throw new NutritionImportCliError(
      'Nutrition import requires --source <source>.',
    );
  }
  const normalized = normalizeCliSource(source);
  if (!isNutritionImportSource(normalized)) {
    throw new NutritionImportCliError(
      `Nutrition import source ${source} is not supported.`,
    );
  }
  if (path === undefined || path.trim() === '') {
    throw new NutritionImportCliError(
      'Nutrition import requires --path <zip-or-directory>.',
    );
  }
  if (datasetVersion === undefined || datasetVersion.trim() === '') {
    throw new NutritionImportCliError(
      'Nutrition import requires --dataset-version <label>.',
    );
  }
  if (normalized !== 'CNF' && flags.encoding !== undefined) {
    throw new NutritionImportCliError(
      'Nutrition import option --encoding is only valid for CNF.',
    );
  }
  if (normalized === 'CNF' && flags['include-branded'] === 'true') {
    throw new NutritionImportCliError(
      'Nutrition import option --include-branded is only valid for USDA_FDC.',
    );
  }
  return {
    command: 'import',
    source: normalized,
    path,
    datasetVersion,
    includeBranded: flags['include-branded'] === 'true',
    keepStaging: flags['keep-staging'] === 'true',
    encoding: flags.encoding ?? null,
  };
}

function normalizeCliSource(source: string): string {
  const trimmed = source.trim();
  if (trimmed.toLowerCase() === 'cnf') {
    return 'CNF';
  }
  if (
    trimmed.toLowerCase() === 'usda_fdc' ||
    trimmed.toLowerCase() === 'usda'
  ) {
    return 'USDA_FDC';
  }
  return trimmed;
}

@Module({
  imports: [PrismaModule, NutritionModule],
})
class NutritionImportCliModule {}

async function main(): Promise<void> {
  let command: NutritionImportCli;
  try {
    command = parseNutritionImportCli(process.argv.slice(2));
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Nutrition import failed.';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
    return;
  }

  let app:
    | Awaited<ReturnType<typeof NestFactory.createApplicationContext>>
    | undefined;
  try {
    app = await NestFactory.createApplicationContext(NutritionImportCliModule, {
      logger: ['log', 'warn', 'error'],
    });
    const core = app.get(ReferenceImportCoreService);
    if (command.command === 'prune') {
      const result = await core.pruneStaging({
        importId: command.importId ?? undefined,
        source:
          command.source === null
            ? undefined
            : isNutritionImportSource(command.source)
              ? command.source
              : undefined,
      });
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    if (command.command === 'resume') {
      const result = await core.resumeFromPath(
        {
          importId: command.importId,
          path: command.path,
          source:
            command.source === null
              ? undefined
              : isNutritionImportSource(command.source)
                ? command.source
                : undefined,
        },
        { onProgress: writeCliProgress },
      );
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    if (command.command === 'report') {
      const stored = await core.getImport(command.importId);
      process.stdout.write(
        `${JSON.stringify({ importId: stored.id, report: stored.report }, null, 2)}\n`,
      );
      return;
    }
    if (command.source === 'USDA_FDC') {
      const imports = app.get(UsdaBulkImportService);
      const result = await imports.importFromPath(
        {
          path: command.path,
          datasetVersion: command.datasetVersion,
          includeBranded: command.includeBranded,
          keepStaging: command.keepStaging,
          requireImportRoot: false,
        },
        { onProgress: writeCliProgress },
      );
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    if (command.source === 'CNF') {
      const imports = app.get(CnfBulkImportService);
      const result = await imports.importFromPath(
        {
          path: command.path,
          datasetVersion: command.datasetVersion,
          keepStaging: command.keepStaging,
          encoding: command.encoding ?? undefined,
        },
        { onProgress: writeCliProgress },
      );
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    const adapter = core.adapter(command.source);
    const result = await core.importFromPath(
      {
        source: adapter.sourceCode,
        path: command.path,
        datasetVersion: command.datasetVersion,
        keepStaging: command.keepStaging,
        options: { includeBranded: command.includeBranded },
      },
      { onProgress: writeCliProgress },
    );
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error: unknown) {
    const message =
      error instanceof NutritionIngestionError || error instanceof Error
        ? error.message
        : 'Nutrition import failed.';
    const logger = new Logger('NutritionImportCli');
    logger.error(`Nutrition import failed: ${message}`);
    process.stderr.write(`Nutrition import failed: ${message}\n`);
    if (error instanceof NutritionImportRunError && error.report !== null) {
      process.stderr.write(`${JSON.stringify(error.report, null, 2)}\n`);
    }
    process.exitCode = 1;
  } finally {
    await app?.close();
  }
}

function writeCliProgress(progress: ReferenceImportProgress): void {
  const counters = formatReferenceProgressCounters(progress);
  const line =
    counters === null
      ? `${progress.stageLabel} · ${progress.progressPercent}%`
      : `${progress.stageLabel} · ${progress.progressPercent}% · ${counters}`;
  process.stderr.write(`${line}\n`);
}

function readFlags(args: readonly string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === undefined || !token.startsWith('--') || token === '--') {
      throw new NutritionImportCliError(
        `Unexpected nutrition import argument "${token ?? ''}".\n${USAGE.trimEnd()}`,
      );
    }
    const name = token.slice(2);
    if (name === 'include-branded' || name === 'keep-staging') {
      if (flags[name] !== undefined) {
        throw new NutritionImportCliError(
          `Nutrition import option --${name} was set more than once.`,
        );
      }
      flags[name] = 'true';
      continue;
    }
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new NutritionImportCliError(
        `Nutrition import option --${name} requires a value.`,
      );
    }
    if (flags[name] !== undefined) {
      throw new NutritionImportCliError(
        `Nutrition import option --${name} was set more than once.`,
      );
    }
    flags[name] = value;
    index += 1;
  }
  return flags;
}

function rejectUnexpected(
  flags: Record<string, string>,
  allowed: readonly string[],
): void {
  for (const name of Object.keys(flags)) {
    if (!allowed.includes(name)) {
      throw new NutritionImportCliError(
        `Nutrition import option --${name} is not valid for this command.`,
      );
    }
  }
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : 'Nutrition import failed.';
    process.stderr.write(`Nutrition import failed: ${message}\n`);
    process.exitCode = 1;
  });
}
