import { detectAnomaliesAndBuildQualityReport } from './anomalies';
import { resolveProcessingConfig, type ProcessingConfig } from './config';
import { deduplicateAndFlagConflicts } from './deduplicate';
import { buildFinancialYearMetrics } from './financials';
import { buildBusinessNarrative } from './narrative';
import { validateAndNormalizeInput } from './normalize';
import { resolveExplicitRevisions } from './revisions';
import { buildCoverageYears, buildTimeline } from './timeline';
import type { ProcessedCompanyReport } from '../types/filings';

/**
 * Single pure entry point for the FileSure data-processing and financial analysis layer.
 *
 * Accepts arbitrary unknown input, never mutates the caller's object, and returns
 * three distinct representations:
 *   1. `source`     — untouched deep-cloned input snapshots.
 *   2. `normalized` — validated, normalized, deduplicated, and revision-resolved records.
 *   3. `derived`    — continuous FY financial metrics, chronological timeline,
 *                     structured data-quality report, and deterministic narrative.
 */
export function processFilings(
  input: unknown,
  configOverrides?: Partial<ProcessingConfig>,
): ProcessedCompanyReport {
  const config = resolveProcessingConfig(configOverrides);

  // Stage 1: Validate & normalize (keeps original dataset intact, isolates malformed records)
  const normalizedStage = validateAndNormalizeInput(input);

  // Stage 2: Exact semantic deduplication & conflicting-ID preservation
  const dedupeStage = deduplicateAndFlagConflicts(normalizedStage.normalizedRecords);

  // Stage 3: Explicit revised Accounts resolution (audit trail retained)
  const revisionStage = resolveExplicitRevisions(dedupeStage.records);

  const reconciledRecords = revisionStage.records;
  const baseFindings = [
    ...normalizedStage.findings,
    ...dedupeStage.findings,
    ...revisionStage.findings,
  ];

  // Stage 4: Determine continuous April–March financial year coverage
  // (includes quarantined Accounts/Annual returns with valid explicit FYs so invalid years are not lost)
  const { years: coverageYears, truncated: timelineTruncated } = buildCoverageYears(
    reconciledRecords,
    config.maxTimelineYears,
    normalizedStage.quarantinedRecords,
  );

  // Stage 5: Anomaly detection, loan chronology checks & deterministic Data Quality Report
  const anomalyStage = detectAnomaliesAndBuildQualityReport(
    reconciledRecords,
    coverageYears,
    timelineTruncated,
    baseFindings,
    config,
    normalizedStage.quarantinedRecords,
  );

  // Stage 6: Chronological event timeline (sorted strictly by normalized filing date)
  const timeline = buildTimeline(reconciledRecords, anomalyStage.dataQuality.findings);

  // Stage 7: Yearly financial metrics, separated traceability & informational processing notes
  const financialStage = buildFinancialYearMetrics(
    reconciledRecords,
    coverageYears,
    timelineTruncated,
    timeline,
    anomalyStage.suspiciousRevenueYears,
    anomalyStage.suspiciousProfitYears,
    anomalyStage.dataQuality.findings,
    normalizedStage.quarantinedRecords,
  );

  // Stage 8: Deterministic plain-English business narrative
  const narrative = buildBusinessNarrative(
    normalizedStage.source,
    financialStage.coverage,
    financialStage.summary,
    financialStage.financialYears,
    timeline,
    anomalyStage.loanChronologyConflicts,
    anomalyStage.dataQuality,
  );

  return {
    config,
    source: normalizedStage.source,
    normalized: {
      records: reconciledRecords,
      activeRecords: reconciledRecords.filter((r) => r.reconciliationStatus === 'active'),
      duplicateGroups: dedupeStage.duplicateGroups,
      conflictGroups: [...dedupeStage.conflictGroups, ...revisionStage.conflictGroups],
      revisionResolutions: revisionStage.revisionResolutions,
      quarantinedRecords: normalizedStage.quarantinedRecords,
    },
    derived: {
      coverage: financialStage.coverage,
      summary: financialStage.summary,
      financialYears: financialStage.financialYears,
      timeline,
      loanChronologyConflicts: anomalyStage.loanChronologyConflicts,
      processingNotes: financialStage.processingNotes,
      dataQuality: anomalyStage.dataQuality,
      narrative,
    },
  };
}
