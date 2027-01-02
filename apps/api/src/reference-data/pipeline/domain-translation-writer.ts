import type { Prisma, PrismaClient } from '../../generated/prisma/client.js';

export interface DomainImportContext {
  importId: string;
  sourceCode: string;
  domain: string;
}

/** Opaque per-import state owned by the domain writer. */
export type DomainWriterState = object;

export interface DomainBatchWriteResult {
  imported: Record<string, number>;
  updated: Record<string, number>;
  processedRows: number;
  entityCounts: Record<string, number>;
}

export interface DomainImportSummary {
  entityCounts: Record<string, number>;
  totalImportedCount: number;
}

/**
 * Writes one domain's translated batches. Core opens the short
 * transactions and checkpoints; the writer owns domain tables.
 */
export interface DomainTranslationWriter<TPlan = unknown> {
  readonly domain: string;

  createState(): DomainWriterState;

  observePlan?(plan: TPlan, state: DomainWriterState): void;

  finishObserve?(state: DomainWriterState): void;

  prepareImport?(
    prisma: PrismaClient,
    context: DomainImportContext,
    state: DomainWriterState,
  ): Promise<void>;

  splitBatches?(plan: TPlan): readonly TPlan[];

  /** Rows in one translated plan or batch. Used to skip resumed writes. */
  planSize?(plan: TPlan): number;

  writeBatch(
    tx: Prisma.TransactionClient,
    context: DomainImportContext,
    plan: TPlan,
    state: DomainWriterState,
  ): Promise<DomainBatchWriteResult>;

  summarizePlan?(plan: TPlan, state: DomainWriterState): DomainImportSummary;

  summarizeImport?(state: DomainWriterState): DomainImportSummary;

  afterImport?(
    context: DomainImportContext & { succeeded: boolean },
  ): Promise<void>;
}
