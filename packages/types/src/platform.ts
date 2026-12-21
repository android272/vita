import type { JsonValue } from './index.js';

/**
 * HTTP shapes for commands, widgets, search, and workspace.
 * The shell in Wave 4 calls these. Contracts live in `@vita/contracts`.
 */

export interface CommandSummary {
  id: string;
  title: string;
  description: string;
  aliases: string[];
  moduleId: string;
  category: string;
  contexts: string[];
  permission: string;
  input: { [key: string]: JsonValue };
  contextPolicy: 'resolve' | 'prompt' | 'unavailable';
  confirm: boolean;
}

export interface CommandMatchHit extends CommandSummary {
  score: number;
}

export type CommandDispatchResponse =
  | { status: 'completed'; output: { [key: string]: JsonValue } }
  | { status: 'prompt'; missing: string[]; explanation: string }
  | { status: 'unavailable'; explanation: string }
  | { status: 'confirmation-required'; explanation: string };

export const WIDGET_DATA_STATES = [
  'loading',
  'empty',
  'error',
  'restricted',
  'ready',
] as const;

export type WidgetDataState = (typeof WIDGET_DATA_STATES)[number];

export interface WidgetSummary {
  id: string;
  moduleId: string;
  title: string;
  description: string;
  icon: string;
  sizes: string[];
  configSchema: { [key: string]: JsonValue };
  defaultConfig: { [key: string]: JsonValue };
  configVersion: number;
  permission: string;
}

export interface WidgetDataRow {
  id: string;
  title: string;
  snippet: string | null;
}

/**
 * Widget data. `rows` contains only records the caller may open.
 * There is no count of hidden rows.
 */
export interface WidgetDataResponse {
  id: string;
  moduleId: string;
  state: WidgetDataState;
  rows: WidgetDataRow[];
  message: string | null;
  config: { [key: string]: JsonValue };
  configVersion: number;
  configDiscarded: boolean;
}

export interface SearchHit {
  providerId: string;
  moduleId: string;
  recordType: string;
  id: string;
  title: string;
  snippet: string | null;
  score: number;
}

/** Search hits the caller may open. `hits` does not include a hidden count. */
export interface SearchResponse {
  query: string;
  hits: SearchHit[];
}

export interface WorkspaceStateBody {
  schemaVersion: number;
  destination: string | null;
  selectedRecordId: string | null;
  tabs: string[];
  filters: { [key: string]: string };
  sort: string | null;
  scroll: number | null;
}

export type WorkspaceResponse =
  | { status: 'restored'; state: WorkspaceStateBody }
  | {
      status: 'landing';
      reason: 'unknown-version' | 'missing-record' | 'unauthorized' | 'invalid';
    };
