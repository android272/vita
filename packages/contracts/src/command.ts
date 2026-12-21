import type { JsonObject } from './json.js';

/**
 * Command contract (docs/MODULES.md section 6).
 * The manifest lists these fields. A later registry binds the handler
 * exported under `id`. This package does not dispatch commands.
 */
export const COMMAND_CONTEXTS = [
  'global',
  'module',
  'route',
  'selection',
] as const;

export type CommandContext = (typeof COMMAND_CONTEXTS)[number];

export const COMMAND_CONTEXT_POLICIES = [
  'resolve',
  'prompt',
  'unavailable',
] as const;

export type CommandContextPolicy = (typeof COMMAND_CONTEXT_POLICIES)[number];

export interface CommandContract {
  /** `<moduleId>.<action>`, for example `recipes.add-ingredient`. */
  id: string;
  title: string;
  description: string;
  aliases: readonly string[];
  moduleId: string;
  category: string;
  contexts: readonly CommandContext[];
  /** A permission id declared on the same manifest. */
  permission: string;
  /**
   * Schema document stored for the server that will validate input.
   * The dispatcher that reads it is a later wave.
   */
  input: JsonObject;
  contextPolicy: CommandContextPolicy;
  /** True for destructive or hard-to-undo actions. */
  confirm: boolean;
}
