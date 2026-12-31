import { compareIsoDates } from './dates';
import type { DraftFinding } from './normalize';
import type {
  ConflictGroup,
  NormalizedFilingRecord,
  RevisionResolution,
} from '../types/filings';

export interface RevisionResolutionResult {
  records: NormalizedFilingRecord[];
  revisionResolutions: RevisionResolution[];
  conflictGroups: ConflictGroup[];
  findings: DraftFinding[];
}

/**
 * Stage 3: Resolve explicit Accounts revisions per financial year.
 *
 * Rules:
 * - Only valid Accounts records (`unitValid === true` and `reconciliationStatus === 'active'`)
 *   participate in active selection.
 * - An explicitly revised Accounts filing (e.g., `note: "Revised"`) supersedes earlier non-revised
 *   (or earlier-dated revised) Accounts filings for the same financial year, provided its filing date
 *   is not earlier than the record(s) it supersedes.
 * - Multiple unrevised Accounts filings for the same financial year are NEVER automatically treated
 *   as revisions; all are marked `conflict` and flagged for manual review.
 * - Originals superseded by a valid revision are retained with `reconciliationStatus: 'superseded'`.
 */
export function resolveExplicitRevisions(
  inputRecords: readonly NormalizedFilingRecord[],
): RevisionResolutionResult {
  const records = inputRecords.map((r) => ({ ...r }));
  const revisionResolutions: RevisionResolution[] = [];
  const conflictGroups: ConflictGroup[] = [];
  const findings: DraftFinding[] = [];

  // Group non-conflicting Accounts filings by explicit financial year
  const accountsByFy = new Map<string, NormalizedFilingRecord[]>();
  for (const rec of records) {
    if (rec.payload.kind !== 'accounts') continue;
    if (rec.reconciliationStatus !== 'active') continue;
    const fy = rec.explicitFinancialYear;
    if (!fy) continue;
    const bucket = accountsByFy.get(fy);
    if (bucket) {
      bucket.push(rec);
    } else {
      accountsByFy.set(fy, [rec]);
    }
  }

  const sortedYears = [...accountsByFy.keys()].sort();

  for (const fy of sortedYears) {
    const group = accountsByFy.get(fy) ?? [];
    if (group.length === 0) continue;

    // Separate valid-unit records from invalid-unit records
    const validGroup = group.filter(
      (r) => r.payload.kind === 'accounts' && r.payload.unitValid,
    );
    const invalidUnitGroup = group.filter(
      (r) => r.payload.kind === 'accounts' && !r.payload.unitValid,
    );

    if (validGroup.length === 0) {
      // Only invalid-unit filing(s) exist for this year; leave active so FY shows invalid_unit status.
      continue;
    }

    if (validGroup.length === 1) {
      const only = validGroup[0];
      if (!only || only.payload.kind !== 'accounts') continue;

      if (invalidUnitGroup.length > 0 && only.payload.isExplicitRevision) {
        // Valid revision supersedes earlier invalid-unit record if filed on or after it
        const earlierInvalid = invalidUnitGroup.filter(
          (inv) => compareIsoDates(inv.filedDate, only.filedDate) <= 0,
        );
        if (earlierInvalid.length > 0) {
          for (const inv of earlierInvalid) {
            inv.reconciliationStatus = 'superseded';
            inv.supersededById = only.id;
            inv.statusReason = `Superseded by valid revised Accounts filing ${only.id}.`;
            only.supersedesIds.push(inv.id);
          }
          only.supersedesIds.sort();
          revisionResolutions.push({
            financialYear: fy,
            activeFilingId: only.id,
            activeRecordKey: only.recordKey,
            supersededFilingIds: earlierInvalid.map((r) => r.id).sort(),
            supersededRecordKeys: earlierInvalid.map((r) => r.recordKey).sort(),
            revisionNote: only.payload.note ?? 'Revised',
          });
          findings.push({
            category: 'revised_filing',
            status: 'auto_resolved',
            severity: 'info',
            relatedFilingIds: [only.id, ...earlierInvalid.map((r) => r.id)].sort(),
            relatedSourceIndices: [
              ...only.sourceIndices,
              ...earlierInvalid.flatMap((r) => r.sourceIndices),
            ].sort((a, b) => a - b),
            relatedFinancialYear: fy,
            relatedFinancialYears: [fy],
            whatHappened: `Explicitly revised Accounts filing ${only.id} (filed ${only.filedDate}) supersedes invalid-unit filing ${earlierInvalid.map((r) => r.id).join(', ')} for FY ${fy}.`,
            whyItMatters: 'The later valid revision provides normalized INR figures for the year.',
            howItWasHandled: 'Used the valid revision for metrics while retaining the earlier filing for audit.',
            requiresManualVerification: false,
          });
          continue;
        }
      }

      if (only.payload.isExplicitRevision) {
        findings.push({
          category: 'orphan_revised_filing',
          status: 'unavailable_information',
          severity: 'low',
          relatedFilingIds: [only.id],
          relatedSourceIndices: [...only.sourceIndices].sort((a, b) => a - b),
          relatedFinancialYear: fy,
          relatedFinancialYears: [fy],
          whatHappened: `Accounts filing ${only.id} for FY ${fy} is marked "${only.payload.note ?? 'Revised'}", but no earlier original Accounts filing for FY ${fy} is present in this dataset.`,
          whyItMatters: 'The superseded prior figures cannot be compared for audit differences.',
          howItWasHandled: 'Used the revised filing as the active record for FY ' + fy + '.',
          requiresManualVerification: false,
        });
      }

      // If an invalid-unit filing coexists with a valid filing and was not superseded above
      // (for example, an invalid-unit record marked Revised), quarantine it so it does not
      // corrupt or block the valid active Accounts record.
      for (const inv of invalidUnitGroup) {
        if (inv.reconciliationStatus === 'active') {
          inv.reconciliationStatus = 'quarantined';
          inv.statusReason = `Excluded from active metrics due to unrecognized monetary unit while valid filing ${only.id} remains active for FY ${fy}.`;
        }
      }
      continue;
    }

    // Multiple valid Accounts filings exist for the same financial year
    const revised = validGroup.filter(
      (r) => r.payload.kind === 'accounts' && r.payload.isExplicitRevision,
    );
    const nonRevised = validGroup.filter(
      (r) => r.payload.kind === 'accounts' && !r.payload.isExplicitRevision,
    );

    const allIds = validGroup.map((r) => r.id).sort();
    const allIndices = validGroup.flatMap((r) => r.sourceIndices).sort((a, b) => a - b);

    // Case 1: None explicitly marked as revised -> do NOT assume second filing is a revision!
    if (revised.length === 0) {
      for (const rec of validGroup) {
        rec.reconciliationStatus = 'conflict';
        rec.statusReason = `Multiple unrevised Accounts filings exist for FY ${fy} (${allIds.join(', ')}).`;
      }
      conflictGroups.push({
        filingId: allIds.join('+'),
        kind: 'multiple_accounts_without_revision',
        financialYear: fy,
        recordKeys: validGroup.map((r) => r.recordKey).sort(),
        filingIds: allIds,
        sourceIndices: allIndices,
        reason: `${validGroup.length} Accounts filings exist for FY ${fy} without an explicit revision marker.`,
      });
      findings.push({
        category: 'multiple_accounts_without_revision',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: allIds,
        relatedSourceIndices: allIndices,
        relatedFinancialYear: fy,
        relatedFinancialYears: [fy],
        whatHappened: `Found ${validGroup.length} Accounts filings (${allIds.join(', ')}) for FY ${fy} with none explicitly marked as a revision.`,
        whyItMatters:
          'A second filing for the same financial year cannot automatically be assumed to supersede the first without an explicit revision marker.',
        howItWasHandled:
          'Preserved all records, marked FY ' + fy + ' as conflicted, and excluded these figures from active financial calculations pending manual review.',
        requiresManualVerification: true,
      });
      continue;
    }

    // Sort revisions by filing date ascending (never array order or ID order)
    const sortedRevised = [...revised].sort((a, b) => compareIsoDates(a.filedDate, b.filedDate));
    const latestRevised = sortedRevised[sortedRevised.length - 1];
    if (!latestRevised || latestRevised.payload.kind !== 'accounts') continue;

    // Ambiguous if multiple revised filings share the exact latest filing date
    const tiedAtLatestDate = sortedRevised.filter((r) => r.filedDate === latestRevised.filedDate);
    if (tiedAtLatestDate.length > 1) {
      for (const rec of validGroup) {
        rec.reconciliationStatus = 'conflict';
        rec.statusReason = `Multiple explicitly revised Accounts filings share the same filing date (${latestRevised.filedDate}) for FY ${fy}.`;
      }
      conflictGroups.push({
        filingId: allIds.join('+'),
        kind: 'ambiguous_revision',
        financialYear: fy,
        recordKeys: validGroup.map((r) => r.recordKey).sort(),
        filingIds: allIds,
        sourceIndices: allIndices,
        reason: `Multiple revised filings share filing date ${latestRevised.filedDate} for FY ${fy}.`,
      });
      findings.push({
        category: 'ambiguous_revision',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: allIds,
        relatedSourceIndices: allIndices,
        relatedFinancialYear: fy,
        relatedFinancialYears: [fy],
        whatHappened: `Multiple revised Accounts filings (${tiedAtLatestDate.map((r) => r.id).sort().join(', ')}) share the same filing date ${latestRevised.filedDate} for FY ${fy}.`,
        whyItMatters: 'Without distinct filing dates or sequence numbers, it is impossible to determine which revision is authoritative.',
        howItWasHandled: 'Marked all filings for FY ' + fy + ' as conflicted and withheld active figures pending manual review.',
        requiresManualVerification: true,
      });
      continue;
    }

    // Ambiguous if any non-revised filing was filed AFTER the latest explicit revision
    const laterNonRevised = nonRevised.filter(
      (nr) => compareIsoDates(nr.filedDate, latestRevised.filedDate) > 0,
    );
    if (laterNonRevised.length > 0) {
      for (const rec of validGroup) {
        rec.reconciliationStatus = 'conflict';
        rec.statusReason = `An unrevised Accounts filing (${laterNonRevised.map((r) => r.id).join(', ')}) has a later filing date than explicit revision ${latestRevised.id}.`;
      }
      conflictGroups.push({
        filingId: allIds.join('+'),
        kind: 'ambiguous_revision',
        financialYear: fy,
        recordKeys: validGroup.map((r) => r.recordKey).sort(),
        filingIds: allIds,
        sourceIndices: allIndices,
        reason: `Unrevised Accounts filing(s) post-date explicit revision ${latestRevised.id} for FY ${fy}.`,
      });
      findings.push({
        category: 'ambiguous_revision',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: allIds,
        relatedSourceIndices: allIndices,
        relatedFinancialYear: fy,
        relatedFinancialYears: [fy],
        whatHappened: `Explicitly revised filing ${latestRevised.id} (filed ${latestRevised.filedDate}) is earlier than unrevised filing(s) ${laterNonRevised.map((r) => `${r.id} (${r.filedDate})`).join(', ')} for FY ${fy}.`,
        whyItMatters: 'Revision chronology conflicts with filing dates, so the authoritative statement is ambiguous.',
        howItWasHandled: 'Marked all filings for FY ' + fy + ' as conflicted pending manual verification.',
        requiresManualVerification: true,
      });
      continue;
    }

    // Valid revision supersedes all earlier valid filings (and any earlier invalid-unit filing)
    const superseded = [
      ...nonRevised,
      ...sortedRevised.slice(0, -1),
      ...invalidUnitGroup.filter((inv) => compareIsoDates(inv.filedDate, latestRevised.filedDate) <= 0),
    ];

    for (const oldRec of superseded) {
      oldRec.reconciliationStatus = 'superseded';
      oldRec.supersededById = latestRevised.id;
      oldRec.statusReason = `Superseded by explicitly revised Accounts filing ${latestRevised.id} (filed ${latestRevised.filedDate}).`;
    }

    latestRevised.supersedesIds = superseded.map((r) => r.id).sort();
    latestRevised.statusReason = `Explicitly revised filing (${latestRevised.payload.note ?? 'Revised'}) selected as active for FY ${fy}.`;

    revisionResolutions.push({
      financialYear: fy,
      activeFilingId: latestRevised.id,
      activeRecordKey: latestRevised.recordKey,
      supersededFilingIds: superseded.map((r) => r.id).sort(),
      supersededRecordKeys: superseded.map((r) => r.recordKey).sort(),
      revisionNote: latestRevised.payload.note ?? 'Revised',
    });

    const supersededList = superseded
      .map((r) => `${r.id} (filed ${r.filedDate})`)
      .sort()
      .join(', ');

    findings.push({
      category: 'revised_filing',
      status: 'auto_resolved',
      severity: 'info',
      relatedFilingIds: [latestRevised.id, ...superseded.map((r) => r.id)].sort(),
      relatedSourceIndices: [
        ...latestRevised.sourceIndices,
        ...superseded.flatMap((r) => r.sourceIndices),
      ].sort((a, b) => a - b),
      relatedFinancialYear: fy,
      relatedFinancialYears: [fy],
      whatHappened: `FY ${fy} has an explicitly revised Accounts filing ${latestRevised.id} (filed ${latestRevised.filedDate}, note: "${latestRevised.payload.note ?? 'Revised'}") following ${supersededList}.`,
      whyItMatters: 'Financial metrics must reflect the latest valid revised statement without double-counting the earlier filing.',
      howItWasHandled: `Selected ${latestRevised.id} as active for FY ${fy} and retained ${superseded.map((r) => r.id).sort().join(', ')} with status "superseded" for audit traceability.`,
      requiresManualVerification: false,
    });
  }

  return {
    records,
    revisionResolutions,
    conflictGroups,
    findings,
  };
}
