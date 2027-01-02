import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Module } from '@nestjs/common';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaModule } from '../prisma/prisma.module.js';
import {
  NutritionImportRunError,
  NutritionIngestionError,
} from './nutrition-ingestion.error.js';
import { NutritionModule } from './nutrition.module.js';
import { ReferenceImportCoreService } from '../reference-data/pipeline/reference-import-core.service.js';
import { UsdaBulkImportService } from './usda-bulk-import.service.js';
import { formatReferenceProgressCounters } from '../reference-data/pipeline/reference-import-progress.js';
import type { ReferenceImportProgress } from '../reference-data/pipeline/reference-import-core.service.js';

const USAGE = `Usage:
  usda-import import --path <directory> --dataset-version <label> [--include-branded] [--keep-staging]
  usda-import resume --import <uuid> --path <file-or-directory>
  usda-import prune [--import <uuid>]
  usda-import report --import <uuid>

Reads USDA FoodData Central CSV files from a local directory.
Foundation Foods and SR Legacy are imported. Branded Foods stay off unless
--include-branded is set. Staging rows are deleted after a successful
translation unless --keep-staging is set. prune deletes staging that was kept
or left behind by a failed import. The NutritionImport audit row stays.
This command does not download files and does not call USDA.
`;

export type UsdaImportCli =
  | {
      command: 'import';
      path: string;
      datasetVersion: string;
      includeBranded: boolean;
      keepStaging: boolean;
    }
  | {
      command: 'resume';
      path: string;
      importId: string;
    }
  | {
      command: 'prune';
      importId: string | null;
    }
  | {
      command: 'report';
      importId: string;
    };

export class UsdaImportCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UsdaImportCliError';
  }
}

export function parseUsdaImportCli(argv: readonly string[]): UsdaImportCli {
  const args = argv.filter((argument) => argument !== '--');
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    throw new UsdaImportCliError(USAGE.trimEnd());
  }
  const command = args[0];
  if (
    command !== 'import' &&
    command !== 'resume' &&
    command !== 'prune' &&
    command !== 'report'
  ) {
    throw new UsdaImportCliError(
      `Unknown USDA command "${command}".\n${USAGE.trimEnd()}`,
    );
  }
  const flags = readFlags(args.slice(1));
  if (command === 'report') {
    rejectUnexpected(flags, ['import']);
    if (flags.import === undefined || flags.import.trim() === '') {
      throw new UsdaImportCliError('USDA report requires --import <uuid>.');
    }
    return { command: 'report', importId: flags.import };
  }
  if (command === 'resume') {
    rejectUnexpected(flags, ['import', 'path']);
    if (flags.import === undefined || flags.import.trim() === '') {
      throw new UsdaImportCliError('USDA resume requires --import <uuid>.');
    }
    if (flags.path === undefined || flags.path.trim() === '') {
      throw new UsdaImportCliError(
        'USDA resume requires --path <file-or-directory>.',
      );
    }
    return { command: 'resume', path: flags.path, importId: flags.import };
  }
  if (command === 'prune') {
    rejectUnexpected(flags, ['import']);
    return { command: 'prune', importId: flags.import ?? null };
  }
  rejectUnexpected(flags, [
    'path',
    'dataset-version',
    'include-branded',
    'keep-staging',
  ]);
  const path = flags.path;
  const datasetVersion = flags['dataset-version'];
  if (path === undefined || path.trim() === '') {
    throw new UsdaImportCliError('USDA import requires --path <directory>.');
  }
  if (datasetVersion === undefined || datasetVersion.trim() === '') {
    throw new UsdaImportCliError(
      'USDA import requires --dataset-version <label>.',
    );
  }
  return {
    command: 'import',
    path,
    datasetVersion,
    includeBranded: flags['include-branded'] === 'true',
    keepStaging: flags['keep-staging'] === 'true',
  };
}

@Module({
  imports: [PrismaModule, NutritionModule],
})
class UsdaImportCliModule {}

async function main(): Promise<void> {
  let command: UsdaImportCli;
  try {
    command = parseUsdaImportCli(process.argv.slice(2));
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'USDA import failed.';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
    return;
  }

  let app:
    | Awaited<ReturnType<typeof NestFactory.createApplicationContext>>
    | undefined;
  try {
    app = await NestFactory.createApplicationContext(UsdaImportCliModule, {
      logger: ['log', 'warn', 'error'],
    });
    const imports = app.get(UsdaBulkImportService);
    if (command.command === 'prune') {
      const result = await imports.pruneStaging(command.importId ?? undefined);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    if (command.command === 'resume') {
      const result = await app.get(ReferenceImportCoreService).resumeFromPath(
        {
          importId: command.importId,
          path: command.path,
          source: 'USDA_FDC',
        },
        {
          onProgress: (progress: ReferenceImportProgress) => {
            const counters = formatReferenceProgressCounters(progress);
            const line =
              counters === null
                ? `${progress.stageLabel} · ${progress.progressPercent}%`
                : `${progress.stageLabel} · ${progress.progressPercent}% · ${counters}`;
            process.stderr.write(`${line}\n`);
          },
        },
      );
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    if (command.command === 'report') {
      const stored = await app
        .get(ReferenceImportCoreService)
        .getImport(command.importId);
      process.stdout.write(
        `${JSON.stringify({ importId: stored.id, report: stored.report }, null, 2)}\n`,
      );
      return;
    }
    const result = await imports.importFromPath(
      {
        path: command.path,
        datasetVersion: command.datasetVersion,
        includeBranded: command.includeBranded,
        keepStaging: command.keepStaging,
        requireImportRoot: false,
      },
      {
        onProgress: (progress: ReferenceImportProgress) => {
          const counters = formatReferenceProgressCounters(progress);
          const line =
            counters === null
              ? `${progress.stageLabel} · ${progress.progressPercent}%`
              : `${progress.stageLabel} · ${progress.progressPercent}% · ${counters}`;
          process.stderr.write(`${line}\n`);
        },
      },
    );
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error: unknown) {
    const message =
      error instanceof NutritionIngestionError || error instanceof Error
        ? error.message
        : 'USDA import failed.';
    const logger = new Logger('UsdaImportCli');
    logger.error(`USDA import failed: ${message}`);
    process.stderr.write(`USDA import failed: ${message}\n`);
    if (error instanceof NutritionImportRunError && error.report !== null) {
      process.stderr.write(`${JSON.stringify(error.report, null, 2)}\n`);
    }
    process.exitCode = 1;
  } finally {
    await app?.close();
  }
}

function readFlags(args: readonly string[]): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    const token = args[index];
    if (token === undefined || !token.startsWith('--') || token === '--') {
      throw new UsdaImportCliError(
        `Unexpected USDA argument "${token ?? ''}".\n${USAGE.trimEnd()}`,
      );
    }
    const name = token.slice(2);
    if (name === 'include-branded' || name === 'keep-staging') {
      if (flags[name] !== undefined) {
        throw new UsdaImportCliError(
          `USDA option --${name} was set more than once.`,
        );
      }
      flags[name] = 'true';
      continue;
    }
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new UsdaImportCliError(`USDA option --${name} requires a value.`);
    }
    if (flags[name] !== undefined) {
      throw new UsdaImportCliError(
        `USDA option --${name} was set more than once.`,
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
      throw new UsdaImportCliError(
        `USDA option --${name} is not valid for this command.`,
      );
    }
  }
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  main().catch((error: unknown) => {
    const message =
      error instanceof Error ? error.message : 'USDA import failed.';
    process.stderr.write(`USDA import failed: ${message}\n`);
    process.exitCode = 1;
  });
}
