import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AuditModule } from '../audit/audit.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { LinkedFoodError } from './linked-food.errors.js';
import { LinkedFoodService } from './linked-food.service.js';

const USAGE = `Usage:
  linked-food link --food <uuid> --food <uuid> [--food <uuid>...]
  linked-food rebuild [--linked <uuid>]
  linked-food priority [--set <source,source,...>]
  linked-food remove-source --source <source>
  linked-food restore-source --source <source>

Links imported catalog foods and rebuilds combined nutrient profiles.
This command talks to PostgreSQL and does not need Redis.
`;

export type LinkedFoodCli =
  | { command: 'link'; foodIds: string[] }
  | { command: 'rebuild'; linkedFoodId: string | null }
  | { command: 'priority'; priority: string[] | null }
  | { command: 'remove-source'; source: string }
  | { command: 'restore-source'; source: string };

export class LinkedFoodCliError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LinkedFoodCliError';
  }
}

export function parseLinkedFoodCli(argv: readonly string[]): LinkedFoodCli {
  const args = argv.filter((argument) => argument !== '--');
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    throw new LinkedFoodCliError(USAGE.trimEnd());
  }
  const command = args[0];
  if (command === 'link') {
    const foodIds = readRepeatedFlag(args.slice(1), 'food');
    if (foodIds.length < 2) {
      throw new LinkedFoodCliError(
        'link requires at least two --food <uuid> values.',
      );
    }
    return { command: 'link', foodIds };
  }
  if (command === 'rebuild') {
    const flags = readFlags(args.slice(1), ['linked']);
    return { command: 'rebuild', linkedFoodId: flags.linked ?? null };
  }
  if (command === 'priority') {
    const flags = readFlags(args.slice(1), ['set']);
    if (flags.set === undefined) {
      return { command: 'priority', priority: null };
    }
    return {
      command: 'priority',
      priority: flags.set
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean),
    };
  }
  if (command === 'remove-source' || command === 'restore-source') {
    const flags = readFlags(args.slice(1), ['source']);
    if (flags.source === undefined || flags.source.trim() === '') {
      throw new LinkedFoodCliError(`${command} requires --source <source>.`);
    }
    return { command, source: flags.source };
  }
  throw new LinkedFoodCliError(
    `Unknown linked-food command "${command}".\n${USAGE.trimEnd()}`,
  );
}

@Module({
  imports: [PrismaModule, AuditModule],
  providers: [LinkedFoodService],
})
class LinkedFoodCliModule {}

async function main(): Promise<void> {
  let command: LinkedFoodCli;
  try {
    command = parseLinkedFoodCli(process.argv.slice(2));
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Linked food command failed.';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
    return;
  }

  let app:
    | Awaited<ReturnType<typeof NestFactory.createApplicationContext>>
    | undefined;
  try {
    app = await NestFactory.createApplicationContext(LinkedFoodCliModule, {
      logger: ['error', 'warn'],
    });
    const linkedFoods = app.get(LinkedFoodService);
    const actor = {
      actor: {
        userId: null,
        kind: 'SYSTEM' as const,
        process: 'nutrition:linked',
      },
      context: 'AUTOMATED' as const,
    };
    if (command.command === 'link') {
      const result = await linkedFoods.link(command.foodIds, actor);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    if (command.command === 'rebuild') {
      const result = await linkedFoods.rebuild(command.linkedFoodId, actor);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    if (command.command === 'priority') {
      const result =
        command.priority === null
          ? await linkedFoods.status()
          : await linkedFoods.setPriority(command.priority, actor);
      process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
      return;
    }
    const result =
      command.command === 'remove-source'
        ? await linkedFoods.withdrawSource(command.source, actor)
        : await linkedFoods.restoreSource(command.source, actor);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } catch (error: unknown) {
    const message =
      error instanceof LinkedFoodError || error instanceof Error
        ? error.message
        : 'Linked food command failed.';
    process.stderr.write(`${message}\n`);
    process.exitCode = 1;
  } finally {
    await app?.close();
  }
}

function readRepeatedFlag(args: readonly string[], name: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === `--${name}`) {
      const value = args[index + 1];
      if (value === undefined || value.startsWith('--')) {
        throw new LinkedFoodCliError(`--${name} needs a value.`);
      }
      values.push(value);
      index += 1;
      continue;
    }
    throw new LinkedFoodCliError(`Unknown flag ${argument}.`);
  }
  return values;
}

function readFlags(
  args: readonly string[],
  allowed: readonly string[],
): Record<string, string> {
  const flags: Record<string, string> = {};
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === undefined || !argument.startsWith('--')) {
      throw new LinkedFoodCliError(`Unexpected argument ${argument ?? ''}.`);
    }
    const name = argument.slice(2);
    if (!allowed.includes(name)) {
      throw new LinkedFoodCliError(`Unknown flag --${name}.`);
    }
    const value = args[index + 1];
    if (value === undefined || value.startsWith('--')) {
      throw new LinkedFoodCliError(`--${name} needs a value.`);
    }
    flags[name] = value;
    index += 1;
  }
  return flags;
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  void main();
}
