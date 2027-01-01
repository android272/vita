import {
  NUTRITION_IMPORT_ENTITY_TYPES,
  NUTRITION_IMPORT_REPORT_REASON_LIMIT,
  NUTRITION_IMPORT_REPORT_SAMPLE_LIMIT,
  NUTRITION_IMPORT_REPORT_UNMAPPED_LIMIT,
  NUTRITION_IMPORT_REPORT_VERSION,
  type NutritionImportEntityCounts,
  type NutritionImportEntityType,
  type NutritionImportPhaseDurations,
  type NutritionImportReasonGroup,
  type NutritionImportReasonSample,
  type NutritionImportReport,
  type NutritionImportReportPhase,
  type NutritionImportUnmappedNutrient,
} from '@vita/types';

export interface NutritionAdapterInspection {
  skipped: NutritionImportReasonGroup[];
  rejected: NutritionImportReasonGroup[];
  unmappedNutrients: NutritionImportUnmappedNutrient[];
  skippedCounts: Partial<Record<NutritionImportEntityType, number>>;
  rejectedCounts: Partial<Record<NutritionImportEntityType, number>>;
}

export interface NutritionAdapterFailure {
  entityType: NutritionImportEntityType;
  reason: string;
  sample: NutritionImportReasonSample;
}

const SOURCE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}$/;
const REASON_CODE = /^[a-z][a-z0-9_]{0,63}$/;
const NUTRIENT_CODE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

export function emptyEntityCounts(): NutritionImportEntityCounts {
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
  NutritionImportEntityType,
  NutritionImportEntityCounts
> {
  return {
    foods: emptyEntityCounts(),
    nutrientDefinitions: emptyEntityCounts(),
    foodNutrients: emptyEntityCounts(),
    portions: emptyEntityCounts(),
    referenceData: emptyEntityCounts(),
  };
}

export function emptyDurations(): NutritionImportPhaseDurations {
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

export function emptyInspection(): NutritionAdapterInspection {
  return {
    skipped: [],
    rejected: [],
    unmappedNutrients: [],
    skippedCounts: {},
    rejectedCounts: {},
  };
}

export function emptySourceCounts(): Record<NutritionImportEntityType, number> {
  return {
    foods: 0,
    nutrientDefinitions: 0,
    foodNutrients: 0,
    portions: 0,
    referenceData: 0,
  };
}

/**
 * Collects a bounded import summary. Adapters add source-specific counts.
 * Catalog writes are recorded only after their transaction commits.
 */
export class NutritionImportReportBuilder {
  private complete = false;
  private failedPhase: NutritionImportReportPhase | null = null;
  private readonly entities = emptyEntityCountMap();
  private readonly skipped = new Map<string, NutritionImportReasonGroup>();
  private skippedOtherCount = 0;
  private readonly rejected = new Map<string, NutritionImportReasonGroup>();
  private rejectedOtherCount = 0;
  private readonly unmapped = new Map<string, number>();
  private unmappedOtherCount = 0;
  private readonly durations = emptyDurations();
  private readonly startedAt = Date.now();

  setReadCounts(
    counts: Readonly<Record<NutritionImportEntityType, number>>,
  ): void {
    for (const entityType of NUTRITION_IMPORT_ENTITY_TYPES) {
      this.entities[entityType].read = counts[entityType];
    }
  }

  setStagedCounts(
    counts: Readonly<Record<NutritionImportEntityType, number>>,
  ): void {
    for (const entityType of NUTRITION_IMPORT_ENTITY_TYPES) {
      this.entities[entityType].staged = counts[entityType];
    }
  }

  addImported(entityType: NutritionImportEntityType, count: number): void {
    this.entities[entityType].imported += count;
  }

  addUpdated(entityType: NutritionImportEntityType, count: number): void {
    this.entities[entityType].updated += count;
  }

  applyInspection(inspection: NutritionAdapterInspection): void {
    for (const entityType of NUTRITION_IMPORT_ENTITY_TYPES) {
      this.entities[entityType].skipped +=
        inspection.skippedCounts[entityType] ?? 0;
      this.entities[entityType].rejected +=
        inspection.rejectedCounts[entityType] ?? 0;
    }
    for (const group of inspection.skipped) {
      this.addReason('skipped', group);
    }
    for (const group of inspection.rejected) {
      this.addReason('rejected', group);
    }
    for (const nutrient of inspection.unmappedNutrients) {
      this.addUnmapped(nutrient.sourceCode, nutrient.count);
    }
  }

  addFailure(failure: NutritionAdapterFailure): void {
    this.entities[failure.entityType].rejected += 1;
    this.addReason('rejected', {
      entityType: failure.entityType,
      reason: failure.reason,
      count: 1,
      samples: [failure.sample],
    });
  }

  setDuration(
    phase: keyof NutritionImportPhaseDurations,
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

  markFailed(phase: NutritionImportReportPhase): void {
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

  snapshot(): NutritionImportReport {
    this.finishTotal();
    return boundReport({
      version: NUTRITION_IMPORT_REPORT_VERSION,
      complete: this.complete,
      failedPhase: this.failedPhase,
      entities: cloneEntities(this.entities),
      skipped: [...this.skipped.values()],
      skippedOtherCount: this.skippedOtherCount,
      rejected: [...this.rejected.values()],
      rejectedOtherCount: this.rejectedOtherCount,
      unmappedNutrients: [...this.unmapped.entries()].map(
        ([sourceCode, count]) => ({ sourceCode, count }),
      ),
      unmappedNutrientsOtherCount: this.unmappedOtherCount,
      durations: { ...this.durations },
    });
  }

  restore(report: NutritionImportReport): void {
    this.complete = report.complete;
    this.failedPhase = report.failedPhase;
    for (const entityType of NUTRITION_IMPORT_ENTITY_TYPES) {
      this.entities[entityType] = { ...report.entities[entityType] };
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
    for (const nutrient of report.unmappedNutrients) {
      this.unmapped.set(nutrient.sourceCode, nutrient.count);
    }
    this.unmappedOtherCount = report.unmappedNutrientsOtherCount;
    Object.assign(this.durations, report.durations);
  }

  private addReason(
    kind: 'skipped' | 'rejected',
    group: NutritionImportReasonGroup,
  ): void {
    const reason = sanitizeReason(group.reason);
    if (reason === null) {
      return;
    }
    const key = `${group.entityType}:${reason}`;
    const target = kind === 'skipped' ? this.skipped : this.rejected;
    const existing = target.get(key);
    if (existing === undefined) {
      if (target.size >= NUTRITION_IMPORT_REPORT_REASON_LIMIT) {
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
    if (this.unmapped.size >= NUTRITION_IMPORT_REPORT_UNMAPPED_LIMIT) {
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
  report: NutritionImportReport,
): NutritionImportReport {
  const skipped = boundGroups(report.skipped, report.skippedOtherCount);
  const rejected = boundGroups(report.rejected, report.rejectedOtherCount);
  const unmapped = boundUnmapped(
    report.unmappedNutrients,
    report.unmappedNutrientsOtherCount,
  );
  return {
    ...report,
    skipped: skipped.groups,
    skippedOtherCount: skipped.otherCount,
    rejected: rejected.groups,
    rejectedOtherCount: rejected.otherCount,
    unmappedNutrients: unmapped.groups,
    unmappedNutrientsOtherCount: unmapped.otherCount,
  };
}

export function incompleteReportFrom(
  stored: NutritionImportReport | null,
): NutritionImportReport {
  if (stored === null) {
    const builder = new NutritionImportReportBuilder();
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
): NutritionImportReasonSample {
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
  groups: readonly NutritionImportReasonGroup[],
  otherCount: number,
): { groups: NutritionImportReasonGroup[]; otherCount: number } {
  const kept: NutritionImportReasonGroup[] = [];
  let extra = otherCount;
  for (const group of groups) {
    const reason = sanitizeReason(group.reason);
    if (reason === null) {
      extra += group.count;
      continue;
    }
    if (kept.length >= NUTRITION_IMPORT_REPORT_REASON_LIMIT) {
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
  groups: readonly NutritionImportUnmappedNutrient[],
  otherCount: number,
): { groups: NutritionImportUnmappedNutrient[]; otherCount: number } {
  const kept: NutritionImportUnmappedNutrient[] = [];
  let extra = otherCount;
  for (const group of groups) {
    const code = sanitizeNutrientCode(group.sourceCode);
    if (code === null) {
      extra += group.count;
      continue;
    }
    if (kept.length >= NUTRITION_IMPORT_REPORT_UNMAPPED_LIMIT) {
      extra += group.count;
      continue;
    }
    kept.push({ sourceCode: code, count: group.count });
  }
  return { groups: kept, otherCount: extra };
}

function sanitizeSamples(
  samples: readonly NutritionImportReasonSample[],
): NutritionImportReasonSample[] {
  const cleaned: NutritionImportReasonSample[] = [];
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
    if (cleaned.length >= NUTRITION_IMPORT_REPORT_SAMPLE_LIMIT) {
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

function reasonKey(group: NutritionImportReasonGroup): string {
  return `${group.entityType}:${group.reason}`;
}

function cloneGroup(
  group: NutritionImportReasonGroup,
): NutritionImportReasonGroup {
  return {
    entityType: group.entityType,
    reason: group.reason,
    count: group.count,
    samples: group.samples.map((sample) => ({ ...sample })),
  };
}

function cloneEntities(
  entities: Record<NutritionImportEntityType, NutritionImportEntityCounts>,
): Record<NutritionImportEntityType, NutritionImportEntityCounts> {
  const cloned = emptyEntityCountMap();
  for (const entityType of NUTRITION_IMPORT_ENTITY_TYPES) {
    cloned[entityType] = { ...entities[entityType] };
  }
  return cloned;
}
