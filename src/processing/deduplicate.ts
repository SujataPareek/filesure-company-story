import type { DraftFinding } from './normalize';
import type {
  ConflictGroup,
  DateInputFormat,
  DuplicateGroup,
  NormalizedFilingRecord,
} from '../types/filings';

export interface DeduplicationResult {
  records: NormalizedFilingRecord[];
  duplicateGroups: DuplicateGroup[];
  conflictGroups: ConflictGroup[];
  findings: DraftFinding[];
}

function mergeFormats(existing: DateInputFormat[], incoming: DateInputFormat[]): DateInputFormat[] {
  const seen = new Set<DateInputFormat>(existing);
  const out = [...existing];
  for (const fmt of incoming) {
    if (!seen.has(fmt)) {
      seen.add(fmt);
      out.push(fmt);
    }
  }
  return out.sort();
}

/**
 * Stage 2: Exact semantic deduplication & conflicting-ID preservation.
 *
 * Rules:
 * - Two records with matching `id` AND identical `semanticKey` (after date & unit normalization)
 *   are merged into a single active record while retaining every source index and raw snapshot.
 * - Two records with matching `id` AND DIFFERENT `semanticKey` are NEVER merged or chosen arbitrarily:
 *   all variants sharing that `id` are marked `conflict` and flagged for manual review.
 * - Order-independent: produces the exact same canonical records regardless of input array ordering.
 */
export function deduplicateAndFlagConflicts(
  inputRecords: readonly NormalizedFilingRecord[],
): DeduplicationResult {
  const byId = new Map<string, NormalizedFilingRecord[]>();

  for (const record of inputRecords) {
    const bucket = byId.get(record.id);
    if (bucket) {
      bucket.push(record);
    } else {
      byId.set(record.id, [record]);
    }
  }

  const outputRecords: NormalizedFilingRecord[] = [];
  const duplicateGroups: DuplicateGroup[] = [];
  const conflictGroups: ConflictGroup[] = [];
  const findings: DraftFinding[] = [];

  const sortedIds = [...byId.keys()].sort((a, b) => a.localeCompare(b));

  for (const filingId of sortedIds) {
    const group = byId.get(filingId) ?? [];
    // Partition by semanticKey so identical copies merge cleanly even inside conflict sets
    const bySemantic = new Map<string, NormalizedFilingRecord[]>();
    for (const rec of group) {
      const bucket = bySemantic.get(rec.semanticKey);
      if (bucket) {
        bucket.push(rec);
      } else {
        bySemantic.set(rec.semanticKey, [rec]);
      }
    }

    const sortedSemanticKeys = [...bySemantic.keys()].sort((a, b) => a.localeCompare(b));
    const hasConflict = sortedSemanticKeys.length > 1;

    const mergedVariants: NormalizedFilingRecord[] = [];

    for (let variantIdx = 0; variantIdx < sortedSemanticKeys.length; variantIdx += 1) {
      const semanticKey = sortedSemanticKeys[variantIdx];
      if (semanticKey === undefined) continue;
      const copies = [...(bySemantic.get(semanticKey) ?? [])].sort(
        (a, b) => (a.sourceIndices[0] ?? 0) - (b.sourceIndices[0] ?? 0),
      );
      const primary = copies[0];
      if (!primary) continue;

      const allSourceIndices = copies
        .flatMap((c) => c.sourceIndices)
        .sort((a, b) => a - b);
      const allFormats = copies.reduce<DateInputFormat[]>(
        (acc, c) => mergeFormats(acc, c.originalDateFormats),
        [],
      );
      const mergedOriginals = copies.slice(1).map((c) => c.originalValues);
      const filedStrings = copies
        .map((c) => String(c.originalValues.filed ?? ''))
        .sort((a, b) => a.localeCompare(b));

      // Stable deterministic record key independent of input order
      const recordKey = hasConflict
        ? `rec-${filingId}-conflict-${variantIdx}`
        : `rec-${filingId}`;

      const mergedRecord: NormalizedFilingRecord = {
        ...primary,
        recordKey,
        sourceIndices: allSourceIndices,
        originalDateFormats: allFormats,
        mergedOriginalValues: mergedOriginals,
        reconciliationStatus: hasConflict ? 'conflict' : 'active',
        statusReason: hasConflict
          ? `Multiple records share filing ID "${filingId}" with differing normalized content.`
          : copies.length > 1
            ? `Deduplicated ${copies.length} semantically identical copies.`
            : null,
      };

      mergedVariants.push(mergedRecord);

      if (copies.length > 1) {
        duplicateGroups.push({
          filingId,
          keptRecordKey: recordKey,
          sourceIndices: allSourceIndices,
          duplicateCount: copies.length,
          originalDateFormats: allFormats,
          originalFiledValues: filedStrings,
        });

        const uniqueFiledFormats = [...new Set(filedStrings)];
        const formatDetail =
          uniqueFiledFormats.length > 1
            ? ` (reported with differing date formats: ${uniqueFiledFormats.join(' and ')}, both normalizing to ${primary.filedDate})`
            : '';

        findings.push({
          category: 'duplicate_record',
          status: 'auto_resolved',
          severity: 'info',
          relatedFilingIds: [filingId],
          relatedSourceIndices: allSourceIndices,
          relatedFinancialYear: primary.timelineFinancialYear,
          relatedFinancialYears: primary.timelineFinancialYear
            ? [primary.timelineFinancialYear]
            : [],
          whatHappened: `Filing ${filingId} (${primary.form}${primary.timelineFinancialYear ? `, FY ${primary.timelineFinancialYear}` : ''}) appeared ${copies.length} times with the same information${formatDetail}.`,
          whyItMatters:
            'Counting duplicate rows twice would distort timelines or event histories.',
          howItWasHandled:
            copies.length === 2
              ? 'Merged into a single active record. Both original records have been retained for inspection.'
              : `Merged into a single active record. All ${copies.length} original records have been retained for inspection.`,
          requiresManualVerification: false,
        });
      }
    }

    if (hasConflict) {
      const allIndices = mergedVariants
        .flatMap((v) => v.sourceIndices)
        .sort((a, b) => a - b);
      const uniqueYears = [
        ...new Set(
          mergedVariants
            .map((v) => v.timelineFinancialYear)
            .filter((fy): fy is string => fy !== null),
        ),
      ].sort();

      conflictGroups.push({
        filingId,
        kind: 'conflicting_filing_id',
        financialYear: uniqueYears[0] ?? null,
        recordKeys: mergedVariants.map((v) => v.recordKey),
        filingIds: [filingId],
        sourceIndices: allIndices,
        reason: `Filing ID "${filingId}" maps to ${mergedVariants.length} records with conflicting normalized content.`,
      });

      findings.push({
        category: 'conflicting_filing_id',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: [filingId],
        relatedSourceIndices: allIndices,
        relatedFinancialYear: uniqueYears[0] ?? null,
        relatedFinancialYears: uniqueYears,
        whatHappened: `Filing ID ${filingId} appears across ${mergedVariants.length} records containing conflicting information.`,
        whyItMatters:
          'When the same filing identifier carries conflicting values, selecting one automatically risks silent data corruption.',
        howItWasHandled:
          'All conflicting versions have been retained for inspection and excluded from financial calculations until reviewed.',
        requiresManualVerification: true,
      });
    }

    outputRecords.push(...mergedVariants);
  }

  return {
    records: outputRecords,
    duplicateGroups,
    conflictGroups,
    findings,
  };
}
