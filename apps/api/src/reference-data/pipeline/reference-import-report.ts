import {
  REFERENCE_IMPORT_REPORT_REASON_LIMIT,
  REFERENCE_IMPORT_REPORT_SAMPLE_LIMIT,
  REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT,
  REFERENCE_IMPORT_REPORT_VERSION,
  type ReferenceImportEntityCounts,
  type ReferenceImportEntityType,
  type ReferenceImportPhaseDurations,
  type ReferenceImportReasonGroup,
  type ReferenceImportReasonSample,
  type ReferenceImportReport,
  type ReferenceImportReportPhase,
  type ReferenceImportUnmappedCode,
} from '@vita/types';

export interface ReferenceAdapterInspection {
  skipped: ReferenceImportReasonGroup[];
  rejected: ReferenceImportReasonGroup[];
  unmappedCodes: ReferenceImportUnmappedCode[];
  skippedCounts: Partial<Record<ReferenceImportEntityType, number>>;
  rejectedCounts: Partial<Record<ReferenceImportEntityType, number>>;
}

export interface ReferenceAdapterFailure {
  entityType: ReferenceImportEntityType;
  reason: string;
  sample: ReferenceImportReasonSample;
}

const SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const REASON_CODE = /^[a-z][a-z0-9_]{0,63}$/;
const NUTRIENT_CODE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function emptyEntityCounts(): ReferenceImportEntityCounts {
  return {
    read: 0,
    staged: 0,
    imported: 0,
    updated: 0,
    skipped: 0,
    rejected: 0,
  };
}

export function emptyEntityCountMap(): Record<
  ReferenceImportEntityType,
  ReferenceImportEntityCounts
> {
  return {};
}

export function emptyDurations(): ReferenceImportPhaseDurations {
  return {
    readingMs: null,
    stagingMs: null,
    validatingMs: null,
    writingMs: null,
    purgingMs: null,
    downloadingMs: null,
    extractingMs: null,
    totalMs: null,
  };
}

export function emptyInspection(): ReferenceAdapterInspection {
  return {
    skipped: [],
    rejected: [],
    unmappedCodes: [],
    skippedCounts: {},
    rejectedCounts: {},
  };
}

/**
 * Collects a bounded import summary. Adapters add source-specific counts.
 * Catalog writes are recorded only after their transaction commits.
 */
export class ReferenceImportReportBuilder {
  private complete = false;
  private failedPhase: ReferenceImportReportPhase | null = null;
  private readonly entities = emptyEntityCountMap();
  private readonly skipped = new Map<string, ReferenceImportReasonGroup>();
  private skippedOtherCount = 0;
  private readonly rejected = new Map<string, ReferenceImportReasonGroup>();
  private rejectedOtherCount = 0;
  private readonly unmapped = new Map<string, number>();
  private unmappedOtherCount = 0;
  private readonly durations = emptyDurations();
  private readonly startedAt = Date.now();

  setReadCounts(
    counts: Readonly<Record<ReferenceImportEntityType, number>>,
  ): void {
    for (const entityType of Object.keys(counts)) {
      this.ensureEntity(entityType).read = counts[entityType] ?? 0;
    }
  }

  setStagedCounts(
    counts: Readonly<Record<ReferenceImportEntityType, number>>,
  ): void {
    for (const entityType of Object.keys(counts)) {
      this.ensureEntity(entityType).staged = counts[entityType] ?? 0;
    }
  }

  addImported(entityType: ReferenceImportEntityType, count: number): void {
    this.ensureEntity(entityType).imported += count;
  }

  addUpdated(entityType: ReferenceImportEntityType, count: number): void {
    this.ensureEntity(entityType).updated += count;
  }

  private ensureEntity(
    entityType: ReferenceImportEntityType,
  ): ReferenceImportEntityCounts {
    const existing = this.entities[entityType];
    if (existing !== undefined) {
      return existing;
    }
    const created = emptyEntityCounts();
    this.entities[entityType] = created;
    return created;
  }

  applyInspection(inspection: ReferenceAdapterInspection): void {
    for (const entityType of Object.keys({
      ...inspection.skippedCounts,
      ...inspection.rejectedCounts,
    })) {
      this.ensureEntity(entityType).skipped +=
        inspection.skippedCounts[entityType] ?? 0;
      this.ensureEntity(entityType).rejected +=
        inspection.rejectedCounts[entityType] ?? 0;
    }
    for (const group of inspection.skipped) {
      this.addReason('skipped', group);
    }
    for (const group of inspection.rejected) {
      this.addReason('rejected', group);
    }
    for (const nutrient of inspection.unmappedCodes) {
      this.addUnmapped(nutrient.sourceCode, nutrient.count);
    }
  }

  addFailure(failure: ReferenceAdapterFailure): void {
    this.ensureEntity(failure.entityType).rejected += 1;
    this.addReason('rejected', {
      entityType: failure.entityType,
      reason: failure.reason,
      count: 1,
      samples: [failure.sample],
    });
  }

  setDuration(
    phase: keyof ReferenceImportPhaseDurations,
    milliseconds: number,
  ): void {
    this.durations[phase] = Math.max(0, Math.round(milliseconds));
  }

  setAcquireDurations(input: {
    downloadingMs?: number | null;
    extractingMs?: number | null;
  }): void {
    if (input.downloadingMs !== undefined) {
      this.durations.downloadingMs =
        input.downloadingMs === null
          ? null
          : Math.max(0, Math.round(input.downloadingMs));
    }
    if (input.extractingMs !== undefined) {
      this.durations.extractingMs =
        input.extractingMs === null
          ? null
          : Math.max(0, Math.round(input.extractingMs));
    }
  }

  markFailed(phase: ReferenceImportReportPhase): void {
    this.complete = false;
    this.failedPhase = phase;
    this.finishTotal();
  }

  markComplete(): void {
    this.complete = true;
    this.failedPhase = null;
    this.finishTotal();
  }

  markIncomplete(): void {
    this.complete = false;
    this.finishTotal();
  }

  snapshot(): ReferenceImportReport {
    this.finishTotal();
    return boundReport({
      version: REFERENCE_IMPORT_REPORT_VERSION,
      complete: this.complete,
      failedPhase: this.failedPhase,
      entities: cloneEntities(this.entities),
      skipped: [...this.skipped.values()],
      skippedOtherCount: this.skippedOtherCount,
      rejected: [...this.rejected.values()],
      rejectedOtherCount: this.rejectedOtherCount,
      unmappedCodes: [...this.unmapped.entries()].map(
        ([sourceCode, count]) => ({ sourceCode, count }),
      ),
      unmappedCodesOtherCount: this.unmappedOtherCount,
      durations: { ...this.durations },
    });
  }

  restore(report: ReferenceImportReport): void {
    this.complete = report.complete;
    this.failedPhase = report.failedPhase;
    for (const [entityType, counts] of Object.entries(report.entities)) {
      this.entities[entityType] = { ...counts };
    }
    this.skipped.clear();
    for (const group of report.skipped) {
      this.skipped.set(reasonKey(group), cloneGroup(group));
    }
    this.skippedOtherCount = report.skippedOtherCount;
    this.rejected.clear();
    for (const group of report.rejected) {
      this.rejected.set(reasonKey(group), cloneGroup(group));
    }
    this.rejectedOtherCount = report.rejectedOtherCount;
    this.unmapped.clear();
    for (const nutrient of report.unmappedCodes) {
      this.unmapped.set(nutrient.sourceCode, nutrient.count);
    }
    this.unmappedOtherCount = report.unmappedCodesOtherCount;
    Object.assign(this.durations, report.durations);
  }

  private addReason(
    kind: 'skipped' | 'rejected',
    group: ReferenceImportReasonGroup,
  ): void {
    const reason = sanitizeReason(group.reason);
    if (reason === null) {
      return;
    }
    const key = `${group.entityType}:${reason}`;
    const target = kind === 'skipped' ? this.skipped : this.rejected;
    const existing = target.get(key);
    if (existing === undefined) {
      if (target.size >= REFERENCE_IMPORT_REPORT_REASON_LIMIT) {
        if (kind === 'skipped') {
          this.skippedOtherCount += group.count;
        } else {
          this.rejectedOtherCount += group.count;
        }
        return;
      }
      target.set(key, {
        entityType: group.entityType,
        reason,
        count: group.count,
        samples: sanitizeSamples(group.samples),
      });
      return;
    }
    existing.count += group.count;
    existing.samples = sanitizeSamples([...existing.samples, ...group.samples]);
  }

  private addUnmapped(sourceCode: string, count: number): void {
    const code = sanitizeNutrientCode(sourceCode);
    if (code === null || count <= 0) {
      return;
    }
    const existing = this.unmapped.get(code);
    if (existing !== undefined) {
      this.unmapped.set(code, existing + count);
      return;
    }
    if (this.unmapped.size >= REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT) {
      this.unmappedOtherCount += count;
      return;
    }
    this.unmapped.set(code, count);
  }

  private finishTotal(): void {
    const parts = [
      this.durations.downloadingMs,
      this.durations.extractingMs,
      this.durations.readingMs,
      this.durations.stagingMs,
      this.durations.validatingMs,
      this.durations.writingMs,
      this.durations.purgingMs,
    ];
    const known = parts.filter((value): value is number => value !== null);
    this.durations.totalMs =
      known.length === 0
        ? Math.max(0, Date.now() - this.startedAt)
        : known.reduce((sum, value) => sum + value, 0);
  }
}

export function boundReport(
  report: ReferenceImportReport,
): ReferenceImportReport {
  const skipped = boundGroups(report.skipped, report.skippedOtherCount);
  const rejected = boundGroups(report.rejected, report.rejectedOtherCount);
  const unmapped = boundUnmapped(
    report.unmappedCodes,
    report.unmappedCodesOtherCount,
  );
  return {
    ...report,
    skipped: skipped.groups,
    skippedOtherCount: skipped.otherCount,
    rejected: rejected.groups,
    rejectedOtherCount: rejected.otherCount,
    unmappedCodes: unmapped.groups,
    unmappedCodesOtherCount: unmapped.otherCount,
  };
}

export function incompleteReportFrom(
  stored: ReferenceImportReport | null,
): ReferenceImportReport {
  if (stored === null) {
    const builder = new ReferenceImportReportBuilder();
    builder.markIncomplete();
    return builder.snapshot();
  }
  return boundReport({
    ...stored,
    complete: false,
  });
}

export function sampleFromSourceId(
  sourceId: string | null,
  fileName: string | null,
  rowNumber: number | null,
): ReferenceImportReasonSample {
  const cleanId = sanitizeSourceId(sourceId);
  if (cleanId !== null) {
    return { sourceId: cleanId, fileName: null, rowNumber: null };
  }
  return {
    sourceId: null,
    fileName: sanitizeFileName(fileName),
    rowNumber:
      rowNumber !== null && Number.isInteger(rowNumber) && rowNumber > 0
        ? rowNumber
        : null,
  };
}

function boundGroups(
  groups: readonly ReferenceImportReasonGroup[],
  otherCount: number,
): { groups: ReferenceImportReasonGroup[]; otherCount: number } {
  const kept: ReferenceImportReasonGroup[] = [];
  let extra = otherCount;
  for (const group of groups) {
    const reason = sanitizeReason(group.reason);
    if (reason === null) {
      extra += group.count;
      continue;
    }
    if (kept.length >= REFERENCE_IMPORT_REPORT_REASON_LIMIT) {
      extra += group.count;
      continue;
    }
    kept.push({
      entityType: group.entityType,
      reason,
      count: group.count,
      samples: sanitizeSamples(group.samples),
    });
  }
  return { groups: kept, otherCount: extra };
}

function boundUnmapped(
  groups: readonly ReferenceImportUnmappedCode[],
  otherCount: number,
): { groups: ReferenceImportUnmappedCode[]; otherCount: number } {
  const kept: ReferenceImportUnmappedCode[] = [];
  let extra = otherCount;
  for (const group of groups) {
    const code = sanitizeNutrientCode(group.sourceCode);
    if (code === null) {
      extra += group.count;
      continue;
    }
    if (kept.length >= REFERENCE_IMPORT_REPORT_UNMAPPED_LIMIT) {
      extra += group.count;
      continue;
    }
    kept.push({ sourceCode: code, count: group.count });
  }
  return { groups: kept, otherCount: extra };
}

function sanitizeSamples(
  samples: readonly ReferenceImportReasonSample[],
): ReferenceImportReasonSample[] {
  const cleaned: ReferenceImportReasonSample[] = [];
  for (const sample of samples) {
    const next = sampleFromSourceId(
      sample.sourceId,
      sample.fileName,
      sample.rowNumber,
    );
    if (
      next.sourceId === null &&
      (next.fileName === null || next.rowNumber === null)
    ) {
      continue;
    }
    if (
      cleaned.some(
        (entry) =>
          entry.sourceId === next.sourceId &&
          entry.fileName === next.fileName &&
          entry.rowNumber === next.rowNumber,
      )
    ) {
      continue;
    }
    cleaned.push(next);
    if (cleaned.length >= REFERENCE_IMPORT_REPORT_SAMPLE_LIMIT) {
      break;
    }
  }
  return cleaned;
}

function sanitizeSourceId(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return SOURCE_ID.test(trimmed) ? trimmed : null;
}

function sanitizeFileName(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return FILE_NAME.test(trimmed) ? trimmed : null;
}

function sanitizeReason(value: string): string | null {
  const trimmed = value.trim();
  return REASON_CODE.test(trimmed) ? trimmed : null;
}

function sanitizeNutrientCode(value: string): string | null {
  const trimmed = value.trim();
  return NUTRIENT_CODE.test(trimmed) ? trimmed : null;
}

function reasonKey(group: ReferenceImportReasonGroup): string {
  return `${group.entityType}:${group.reason}`;
}

function cloneGroup(
  group: ReferenceImportReasonGroup,
): ReferenceImportReasonGroup {
  return {
    entityType: group.entityType,
    reason: group.reason,
    count: group.count,
    samples: group.samples.map((sample) => ({ ...sample })),
  };
}

function cloneEntities(
  entities: Record<ReferenceImportEntityType, ReferenceImportEntityCounts>,
): Record<ReferenceImportEntityType, ReferenceImportEntityCounts> {
  const cloned: Record<string, ReferenceImportEntityCounts> = {};
  for (const [entityType, counts] of Object.entries(entities)) {
    cloned[entityType] = { ...counts };
  }
  return cloned;
}
