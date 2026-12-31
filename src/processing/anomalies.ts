import { compareIsoDates, diffIsoDays, parseFinancialYear } from './dates';
import {
  absBigInt,
  formatInrCompact,
  formatInrExact,
  formatRatioMultiple,
  isRatioAtLeast,
} from './money';
import type { DraftFinding } from './normalize';
import type { ProcessingConfig } from './config';
import type {
  DataQualityFinding,
  DataQualityReport,
  DataQualitySeverity,
  DataQualityStatus,
  LoanChronologyCheck,
  NormalizedFilingRecord,
  QuarantinedRecord,
  VariationKind,
} from '../types/filings';

interface TransitionCheck {
  prevFy: string;
  currFy: string;
  prevRec: NormalizedFilingRecord;
  currRec: NormalizedFilingRecord;
  revFlagged: boolean;
  revDirection: 'drop' | 'jump' | null;
  revRatioText: string | null;
  revIsSmallBaseline: boolean;
  profitFlagged: boolean;
  profitDirection: 'drop' | 'jump' | null;
  profitRatioText: string | null;
  profitIsSmallBaseline: boolean;
  overallDirection: 'drop' | 'jump' | 'mixed';
}

export interface AnomalyAnalysisResult {
  suspiciousRevenueYears: Set<string>;
  suspiciousProfitYears: Set<string>;
  suspiciousFinancialYears: Set<string>;
  loanChronologyConflicts: LoanChronologyCheck[];
  dataQuality: DataQualityReport;
}

const SEVERITY_RANK: Readonly<Record<DataQualitySeverity, number>> = {
  high: 0,
  medium: 1,
  low: 2,
  info: 3,
};

const STATUS_RANK: Readonly<Record<DataQualityStatus, number>> = {
  needs_review: 0,
  unavailable_information: 1,
  auto_resolved: 2,
};

function getAccountsAmounts(record: NormalizedFilingRecord): {
  revenuePaise: bigint;
  profitPaise: bigint;
  rawUnit: string;
} | null {
  if (record.payload.kind !== 'accounts') return null;
  if (!record.payload.unitValid || !record.payload.revenue || !record.payload.profit) return null;
  return {
    revenuePaise: record.payload.revenue.paise,
    profitPaise: record.payload.profit.paise,
    rawUnit: record.payload.rawUnit,
  };
}

function checkMagnitudeShift(
  prevPaise: bigint,
  currPaise: bigint,
  threshold: number,
  minBaselinePaise: bigint,
  smallBaselinePaise: bigint,
  requireSameSign: boolean,
): {
  flagged: boolean;
  direction: 'drop' | 'jump' | null;
  ratioText: string | null;
  isSmallBaseline: boolean;
} {
  if (prevPaise === 0n || currPaise === 0n) {
    return { flagged: false, direction: null, ratioText: null, isSmallBaseline: false };
  }
  if (requireSameSign && (prevPaise < 0n) !== (currPaise < 0n)) {
    return { flagged: false, direction: null, ratioText: null, isSmallBaseline: false };
  }

  const absPrev = absBigInt(prevPaise);
  const absCurr = absBigInt(currPaise);
  if (absPrev < minBaselinePaise) {
    return { flagged: false, direction: null, ratioText: null, isSmallBaseline: false };
  }

  const isSmallBaseline = absPrev < smallBaselinePaise;

  if (isRatioAtLeast(absCurr, absPrev, threshold)) {
    return {
      flagged: true,
      direction: 'jump',
      ratioText: formatRatioMultiple(absCurr, absPrev),
      isSmallBaseline,
    };
  }
  if (isRatioAtLeast(absPrev, absCurr, threshold)) {
    return {
      flagged: true,
      direction: 'drop',
      ratioText: formatRatioMultiple(absPrev, absCurr),
      isSmallBaseline,
    };
  }
  return { flagged: false, direction: null, ratioText: null, isSmallBaseline: false };
}

function isWithinThreshold(aPaise: bigint, bPaise: bigint, threshold: number): boolean {
  const absA = absBigInt(aPaise);
  const absB = absBigInt(bPaise);
  if (absA === 0n || absB === 0n) return false;
  return !isRatioAtLeast(absA, absB, threshold) && !isRatioAtLeast(absB, absA, threshold);
}

/**
 * Checks whether multiplying or dividing an outlier value by 100 (the exact gap between
 * lakhs and crores) aligns it within the configured ratio threshold of its neighbor(s).
 * Never mutates data — used strictly for descriptive review context.
 */
function buildPossibleScaleContext(
  currRev: bigint,
  prevRev: bigint,
  nextRev: bigint | null,
  threshold: number,
  rawUnit: string,
): string {
  const scaledUp = currRev * 100n;
  const scaledDown = currRev / 100n;
  const lower = rawUnit.trim().toLowerCase();

  const upMatchesPrev = isWithinThreshold(scaledUp, prevRev, threshold);
  const upMatchesNext = nextRev === null ? true : isWithinThreshold(scaledUp, nextRev, threshold);
  if (upMatchesPrev && upMatchesNext) {
    const unitHint =
      lower === 'lakh' || lower === 'lakhs'
        ? ' (for example, lakhs instead of crores)'
        : ' (possible unit or decimal-place discrepancy)';
    return ` Reported in "${rawUnit}"; a shift of roughly two orders of magnitude (100x) is consistent with a possible unit labeling discrepancy${unitHint}, though this cannot be confirmed without source financial statements.`;
  }

  const downMatchesPrev = scaledDown > 0n && isWithinThreshold(scaledDown, prevRev, threshold);
  const downMatchesNext =
    nextRev === null ? true : scaledDown > 0n && isWithinThreshold(scaledDown, nextRev, threshold);
  if (downMatchesPrev && downMatchesNext) {
    const unitHint =
      lower === 'crore' || lower === 'crores'
        ? ' (for example, crores instead of lakhs)'
        : ' (possible unit or decimal-place discrepancy)';
    return ` Reported in "${rawUnit}"; a shift of roughly two orders of magnitude (100x) is consistent with a possible unit labeling discrepancy${unitHint}, though this cannot be confirmed without source financial statements.`;
  }

  return '';
}

function formatTransitionMetricsSummary(t: TransitionCheck): string {
  const parts: string[] = [];
  if (t.revFlagged && t.revDirection && t.revRatioText) {
    parts.push(`revenue ${t.revDirection === 'drop' ? 'dropped' : 'jumped'} ${t.revRatioText}`);
  }
  if (t.profitFlagged && t.profitDirection && t.profitRatioText) {
    parts.push(`profit ${t.profitDirection === 'drop' ? 'dropped' : 'jumped'} ${t.profitRatioText}`);
  }
  return parts.join(' and ');
}

function finalizeFindings(drafts: readonly DraftFinding[]): DataQualityReport {
  const dedupedDrafts = drafts.map((draft) => ({
    ...draft,
    relatedFilingIds: [...new Set(draft.relatedFilingIds)].sort((a, b) => a.localeCompare(b)),
    relatedSourceIndices: [...new Set(draft.relatedSourceIndices)].sort((a, b) => a - b),
    relatedFinancialYears: [...new Set(draft.relatedFinancialYears)].sort((a, b) =>
      a.localeCompare(b),
    ),
  }));

  dedupedDrafts.sort((a, b) => {
    const sevDiff = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
    if (sevDiff !== 0) return sevDiff;
    const statusDiff = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (statusDiff !== 0) return statusDiff;
    const catDiff = a.category.localeCompare(b.category);
    if (catDiff !== 0) return catDiff;
    const fyDiff = (a.relatedFinancialYear ?? '').localeCompare(b.relatedFinancialYear ?? '');
    if (fyDiff !== 0) return fyDiff;
    const idDiff = a.relatedFilingIds
      .join('|')
      .localeCompare(b.relatedFilingIds.join('|'));
    if (idDiff !== 0) return idDiff;
    return a.whatHappened.localeCompare(b.whatHappened);
  });

  const findings: DataQualityFinding[] = dedupedDrafts.map((draft, idx) => ({
    id: `DQ-${String(idx + 1).padStart(3, '0')}`,
    ...draft,
  }));

  const bySeverity: Record<DataQualitySeverity, number> = {
    high: 0,
    medium: 0,
    low: 0,
    info: 0,
  };
  let autoResolvedCount = 0;
  let unavailableInformationCount = 0;
  let needsReviewCount = 0;
  let manualVerificationCount = 0;

  for (const finding of findings) {
    bySeverity[finding.severity] += 1;
    if (finding.status === 'auto_resolved') autoResolvedCount += 1;
    else if (finding.status === 'unavailable_information') unavailableInformationCount += 1;
    else needsReviewCount += 1;

    if (finding.requiresManualVerification) manualVerificationCount += 1;
  }

  return {
    summary: {
      total: findings.length,
      autoResolvedCount,
      unavailableInformationCount,
      needsReviewCount,
      manualVerificationCount,
      bySeverity,
    },
    findings,
  };
}

/**
 * Stage 4: Detect cross-record anomalies, coverage gaps, and loan chronology conflicts,
 * then combine all findings into a deterministically ordered DataQualityReport.
 */
export function detectAnomaliesAndBuildQualityReport(
  records: readonly NormalizedFilingRecord[],
  coverageYears: readonly string[],
  timelineTruncated: boolean,
  baseFindings: readonly DraftFinding[],
  config: ProcessingConfig,
  quarantinedRecords: readonly QuarantinedRecord[] = [],
): AnomalyAnalysisResult {
  const findings: DraftFinding[] = [...baseFindings];
  const suspiciousRevenueYears = new Set<string>();
  const suspiciousProfitYears = new Set<string>();
  const loanChronologyConflicts: LoanChronologyCheck[] = [];

  if (timelineTruncated && coverageYears.length > 0) {
    findings.push({
      category: 'timeline_cap_exceeded',
      status: 'needs_review',
      severity: 'medium',
      relatedFilingIds: [],
      relatedSourceIndices: [],
      relatedFinancialYear: coverageYears[0] ?? null,
      relatedFinancialYears: [],
      whatHappened: `The span of filing financial years exceeds the configured limit of ${config.maxTimelineYears} years.`,
      whyItMatters:
        'An unusually wide span typically indicates an erroneous year value in a source filing and could exhaust browser memory.',
      howItWasHandled: `Capped the generated continuous timeline at ${config.maxTimelineYears} years starting from ${coverageYears[0]}.`,
      requiresManualVerification: true,
    });
  }

  // Index quarantined Accounts and Annual returns with valid explicit FYs so we never
  // conflate "existing filing excluded due to invalid data" with "genuinely missing".
  const quarantinedAccountsByFy = new Set<string>();
  const quarantinedAnnualReturnsByFy = new Set<string>();
  for (const q of quarantinedRecords) {
    if (!q.financialYear) continue;
    const parsedFy = parseFinancialYear(q.financialYear);
    if (!parsedFy.valid) continue;
    const formLower = q.form?.trim().toLowerCase();
    if (formLower === 'accounts') {
      quarantinedAccountsByFy.add(parsedFy.normalized);
    } else if (formLower === 'annual return') {
      quarantinedAnnualReturnsByFy.add(parsedFy.normalized);
    }
  }

  // Index Accounts and Annual returns by financial year
  const activeValidAccountsByFy = new Map<string, NormalizedFilingRecord>();
  const anyAccountsByFy = new Map<string, NormalizedFilingRecord[]>();
  const activeAnnualReturnsByFy = new Map<string, NormalizedFilingRecord[]>();
  const conflictedAnnualReturnFys = new Set<string>();

  for (const rec of records) {
    if (rec.payload.kind === 'accounts' && rec.explicitFinancialYear) {
      const bucket = anyAccountsByFy.get(rec.explicitFinancialYear);
      if (bucket) bucket.push(rec);
      else anyAccountsByFy.set(rec.explicitFinancialYear, [rec]);

      if (rec.reconciliationStatus === 'active' && rec.payload.unitValid) {
        activeValidAccountsByFy.set(rec.explicitFinancialYear, rec);
      }
    }

    if (rec.payload.kind === 'annual_return' && rec.explicitFinancialYear) {
      if (rec.reconciliationStatus === 'conflict') {
        conflictedAnnualReturnFys.add(rec.explicitFinancialYear);
      } else if (rec.reconciliationStatus === 'active') {
        const bucket = activeAnnualReturnsByFy.get(rec.explicitFinancialYear);
        if (bucket) bucket.push(rec);
        else activeAnnualReturnsByFy.set(rec.explicitFinancialYear, [rec]);
      }
    }
  }

  // Flag multiple conflicting unrevised Annual return filings in the same FY
  for (const [fy, arRecords] of [...activeAnnualReturnsByFy.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    if (arRecords.length > 1) {
      conflictedAnnualReturnFys.add(fy);
      const ids = arRecords.map((r) => r.id).sort();
      findings.push({
        category: 'conflicting_filing_id',
        status: 'needs_review',
        severity: 'medium',
        relatedFilingIds: ids,
        relatedSourceIndices: arRecords.flatMap((r) => r.sourceIndices),
        relatedFinancialYear: fy,
        relatedFinancialYears: [fy],
        whatHappened: `Found ${arRecords.length} active Annual return filings (${ids.join(', ')}) for FY ${fy}.`,
        whyItMatters: 'Multiple annual returns for the same year make shareholder count ambiguous.',
        howItWasHandled: 'Withheld shareholder count for FY ' + fy + ' pending manual review.',
        requiresManualVerification: true,
      });
    }
  }

  // 1. Missing Accounts years inside continuous coverage (excludes FYs that have quarantined Accounts)
  for (const fy of coverageYears) {
    if (!anyAccountsByFy.has(fy) && !quarantinedAccountsByFy.has(fy)) {
      const fyEventIds = records
        .filter((r) => r.timelineFinancialYear === fy && r.reconciliationStatus === 'active')
        .map((r) => r.id)
        .sort();
      const contextSuffix =
        fyEventIds.length > 0
          ? ` Other filings (${fyEventIds.join(', ')}) do appear in this financial year.`
          : '';
      findings.push({
        category: 'missing_accounts_year',
        status: 'unavailable_information',
        severity: 'medium',
        relatedFilingIds: fyEventIds,
        relatedSourceIndices: [],
        relatedFinancialYear: fy,
        relatedFinancialYears: [fy],
        whatHappened: `No Accounts filing is present for FY ${fy}.${contextSuffix}`,
        whyItMatters:
          'Revenue, profit, and consecutive year-on-year growth cannot be calculated for or across a missing financial year.',
        howItWasHandled:
          'Retained FY ' + fy + ' on the continuous timeline with null financial metrics (never zero or interpolated) and suppressed YoY growth across the gap.',
        requiresManualVerification: true,
      });
    }
  }

  // 2. Incomplete Annual return coverage (without unsupported compliance claims)
  if (config.flagMissingAnnualReturns && coverageYears.length > 0) {
    const missingArYears = coverageYears.filter(
      (fy) =>
        !activeAnnualReturnsByFy.has(fy) &&
        !conflictedAnnualReturnFys.has(fy) &&
        !quarantinedAnnualReturnsByFy.has(fy),
    );
    const invalidArYears = coverageYears.filter(
      (fy) => !activeAnnualReturnsByFy.has(fy) && quarantinedAnnualReturnsByFy.has(fy),
    );
    if (missingArYears.length > 0) {
      const presentArYears = coverageYears.filter((fy) => activeAnnualReturnsByFy.has(fy));
      const invalidNote =
        invalidArYears.length > 0
          ? ` Excluded due to invalid filing data (tracked separately): ${invalidArYears.join(', ')}.`
          : '';
      findings.push({
        category: 'incomplete_annual_return_coverage',
        status: 'unavailable_information',
        severity: 'medium',
        relatedFilingIds: records
          .filter((r) => r.payload.kind === 'annual_return' && r.reconciliationStatus === 'active')
          .map((r) => r.id),
        relatedSourceIndices: [],
        relatedFinancialYear: null,
        relatedFinancialYears: missingArYears,
        whatHappened: `Annual return records are present for ${presentArYears.length} of ${coverageYears.length} financial years in this dataset; absent for: ${missingArYears.join(', ')}.${invalidNote}`,
        whyItMatters:
          'Shareholder count data is unavailable for years without an annual return in this extract. Absence in this dataset does not establish non-filing or non-compliance.',
        howItWasHandled:
          'Marked shareholder counts as information unavailable for absent years without making regulatory or compliance assertions.',
        requiresManualVerification: true,
      });
    }
  }

  // 3. Zero or negative revenue checks on active valid Accounts
  for (const fy of coverageYears) {
    const acc = activeValidAccountsByFy.get(fy);
    if (!acc) continue;
    const amounts = getAccountsAmounts(acc);
    if (!amounts) continue;

    if (amounts.revenuePaise === 0n) {
      findings.push({
        category: 'zero_revenue',
        status: 'unavailable_information',
        severity: 'info',
        relatedFilingIds: [acc.id],
        relatedSourceIndices: acc.sourceIndices,
        relatedFinancialYear: fy,
        relatedFinancialYears: [fy],
        whatHappened: `Accounts filing ${acc.id} for FY ${fy} reports revenue of ₹0 (distinct from missing data).`,
        whyItMatters:
          'Profit margin and percentage growth from a zero baseline are mathematically undefined and would be misleading.',
        howItWasHandled:
          'Retained ₹0 as reported revenue. Profit margin and growth comparison are unavailable from a zero baseline, while absolute rupee changes remain shown.',
        requiresManualVerification: false,
      });
    } else if (amounts.revenuePaise < 0n) {
      findings.push({
        category: 'negative_revenue',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: [acc.id],
        relatedSourceIndices: acc.sourceIndices,
        relatedFinancialYear: fy,
        relatedFinancialYears: [fy],
        whatHappened: `Accounts filing ${acc.id} for FY ${fy} reports negative revenue (${formatInrExact(amounts.revenuePaise)}).`,
        whyItMatters:
          'Negative revenue is unusual in corporate accounts and invalidates standard profit margin and percentage growth calculations.',
        howItWasHandled:
          'Shown as originally reported. Profit margin and growth comparison are unavailable until reviewed.',
        requiresManualVerification: true,
      });
    }
  }

  // 4. Suspicious order-of-magnitude variation across consecutive Accounts years
  const minBaselinePaise = BigInt(Math.round(config.minBaselineInrForRatioCheck * 100));
  const smallBaselinePaise = BigInt(Math.round(config.smallBaselineInrThreshold * 100));
  const transitionsByCurrFy = new Map<string, TransitionCheck>();
  const transitionsByPrevFy = new Map<string, TransitionCheck>();
  const allFlaggedTransitions: TransitionCheck[] = [];

  for (let i = 1; i < coverageYears.length; i += 1) {
    const prevFy = coverageYears[i - 1];
    const currFy = coverageYears[i];
    if (!prevFy || !currFy) continue;
    const prevRec = activeValidAccountsByFy.get(prevFy);
    const currRec = activeValidAccountsByFy.get(currFy);
    if (!prevRec || !currRec) continue;

    const prevAmt = getAccountsAmounts(prevRec);
    const currAmt = getAccountsAmounts(currRec);
    if (!prevAmt || !currAmt) continue;

    const revCheck = checkMagnitudeShift(
      prevAmt.revenuePaise,
      currAmt.revenuePaise,
      config.suspiciousRatioThreshold,
      minBaselinePaise,
      smallBaselinePaise,
      true,
    );
    const profitCheck = config.checkProfitRatioThreshold
      ? checkMagnitudeShift(
          prevAmt.profitPaise,
          currAmt.profitPaise,
          config.suspiciousRatioThreshold,
          minBaselinePaise,
          smallBaselinePaise,
          true,
        )
      : { flagged: false, direction: null, ratioText: null, isSmallBaseline: false };

    if (!revCheck.flagged && !profitCheck.flagged) continue;

    let overallDirection: 'drop' | 'jump' | 'mixed' = 'mixed';
    if (revCheck.flagged && !profitCheck.flagged && revCheck.direction) {
      overallDirection = revCheck.direction;
    } else if (!revCheck.flagged && profitCheck.flagged && profitCheck.direction) {
      overallDirection = profitCheck.direction;
    } else if (revCheck.direction && revCheck.direction === profitCheck.direction) {
      overallDirection = revCheck.direction;
    }

    const transition: TransitionCheck = {
      prevFy,
      currFy,
      prevRec,
      currRec,
      revFlagged: revCheck.flagged,
      revDirection: revCheck.direction,
      revRatioText: revCheck.ratioText,
      revIsSmallBaseline: revCheck.isSmallBaseline,
      profitFlagged: profitCheck.flagged,
      profitDirection: profitCheck.direction,
      profitRatioText: profitCheck.ratioText,
      profitIsSmallBaseline: profitCheck.isSmallBaseline,
      overallDirection,
    };

    transitionsByCurrFy.set(currFy, transition);
    transitionsByPrevFy.set(prevFy, transition);
    allFlaggedTransitions.push(transition);
  }

  // First pass: detect isolated single-year outliers (both V-shaped drops and upward spikes)
  const handledTransitions = new Set<string>();
  for (let i = 1; i < coverageYears.length - 1; i += 1) {
    const midFy = coverageYears[i];
    if (!midFy) continue;
    const incoming = transitionsByCurrFy.get(midFy);
    const outgoing = transitionsByPrevFy.get(midFy);
    if (!incoming || !outgoing) continue;

    const isOpposite =
      (incoming.overallDirection === 'drop' && outgoing.overallDirection === 'jump') ||
      (incoming.overallDirection === 'jump' && outgoing.overallDirection === 'drop');
    if (!isOpposite) continue;

    const prevAmt = getAccountsAmounts(incoming.prevRec);
    const currAmt = getAccountsAmounts(incoming.currRec);
    const nextAmt = getAccountsAmounts(outgoing.currRec);
    if (!prevAmt || !currAmt || !nextAmt) continue;

    // Verify neighbors are consistent with each other (confirming midFy is the isolated outlier)
    const revFlaggedInPair = incoming.revFlagged || outgoing.revFlagged;
    const profitFlaggedInPair = incoming.profitFlagged || outgoing.profitFlagged;
    const revNeighborsOk =
      !revFlaggedInPair ||
      isWithinThreshold(prevAmt.revenuePaise, nextAmt.revenuePaise, config.suspiciousRatioThreshold);
    const profitNeighborsOk =
      !profitFlaggedInPair ||
      isWithinThreshold(prevAmt.profitPaise, nextAmt.profitPaise, config.suspiciousRatioThreshold);

    if (!revNeighborsOk || !profitNeighborsOk) continue;

    if (revFlaggedInPair) suspiciousRevenueYears.add(midFy);
    if (profitFlaggedInPair) suspiciousProfitYears.add(midFy);
    handledTransitions.add(`${incoming.prevFy}->${incoming.currFy}`);
    handledTransitions.add(`${outgoing.prevFy}->${outgoing.currFy}`);

    const scaleNote = incoming.revFlagged
      ? buildPossibleScaleContext(
          currAmt.revenuePaise,
          prevAmt.revenuePaise,
          nextAmt.revenuePaise,
          config.suspiciousRatioThreshold,
          currAmt.rawUnit,
        )
      : '';

    const originalRevText =
      incoming.currRec.originalValues.revenue !== undefined &&
      incoming.currRec.originalValues.unit !== undefined
        ? `${incoming.currRec.originalValues.revenue} ${incoming.currRec.originalValues.unit}`
        : formatInrCompact(currAmt.revenuePaise);
    const originalProfitText =
      incoming.currRec.originalValues.profit !== undefined &&
      incoming.currRec.originalValues.unit !== undefined
        ? `${incoming.currRec.originalValues.profit} ${incoming.currRec.originalValues.unit}`
        : formatInrCompact(currAmt.profitPaise);

    const suppressionTarget =
      revFlaggedInPair && profitFlaggedInPair
        ? 'revenue and profit'
        : revFlaggedInPair
          ? 'revenue'
          : 'profit';

    findings.push({
      category: 'suspicious_financial_variation',
      status: 'needs_review',
      severity: 'high',
      variationKind: 'isolated_outlier',
      relatedFilingIds: [incoming.prevRec.id, incoming.currRec.id, outgoing.currRec.id],
      relatedSourceIndices: [
        ...incoming.prevRec.sourceIndices,
        ...incoming.currRec.sourceIndices,
        ...outgoing.currRec.sourceIndices,
      ],
      relatedFinancialYear: midFy,
      relatedFinancialYears: [incoming.prevFy, midFy, outgoing.currFy],
      whatHappened: `FY ${midFy} (${incoming.currRec.id}: revenue ${originalRevText}, profit ${originalProfitText}) differs by ${config.suspiciousRatioThreshold} times or more from both neighboring years: from FY ${incoming.prevFy} (${formatTransitionMetricsSummary(incoming)}) and to FY ${outgoing.currFy} (${formatTransitionMetricsSummary(outgoing)}).`,
      whyItMatters: `This flags a review-worthy unusual variation, not a confirmed data error. An abrupt one-year shift followed by a reversal makes year-on-year growth percentages entering and leaving FY ${midFy} misleading.${scaleNote}`,
      howItWasHandled: `Values and unit ("${currAmt.rawUnit}") are shown as originally reported without automatic correction. FY ${midFy} is flagged for review, and growth comparisons entering and leaving FY ${midFy} for ${suppressionTarget} are unavailable.`,
      requiresManualVerification: true,
    });
  }

  // Second pass: emit findings for non-isolated shifts (final-year jumps, sustained drops, small-baseline swings)
  for (const t of allFlaggedTransitions) {
    const key = `${t.prevFy}->${t.currFy}`;
    if (handledTransitions.has(key)) continue;

    if (t.revFlagged) suspiciousRevenueYears.add(t.currFy);
    if (t.profitFlagged) suspiciousProfitYears.add(t.currFy);

    const prevAmt = getAccountsAmounts(t.prevRec);
    const currAmt = getAccountsAmounts(t.currRec);

    const allFlaggedAreSmallBaseline =
      (!t.revFlagged || t.revIsSmallBaseline) &&
      (!t.profitFlagged || t.profitIsSmallBaseline);

    const variationKind: VariationKind = allFlaggedAreSmallBaseline
      ? 'small_baseline_effect'
      : 'sustained_shift';

    const severity: DataQualitySeverity = allFlaggedAreSmallBaseline
      ? t.revFlagged
        ? 'medium'
        : 'low'
      : 'high';

    const suppressionTarget =
      t.revFlagged && t.profitFlagged
        ? 'revenue and profit'
        : t.revFlagged
          ? 'revenue'
          : 'profit';

    const baselineThresholdText = formatInrCompact(smallBaselinePaise);

    const whyDetail = allFlaggedAreSmallBaseline
      ? `This flags a review-worthy unusual variation, not a confirmed data error. Because the FY ${t.prevFy} baseline is very small (below ${baselineThresholdText}), even a modest absolute INR change produces an extreme multiple and percentage.`
      : `This flags a review-worthy unusual variation, not a confirmed data error. Large order-of-magnitude shifts can reflect genuine business changes or reporting/unit issues and warrant verification.${
          prevAmt && currAmt && t.revFlagged
            ? buildPossibleScaleContext(
                currAmt.revenuePaise,
                prevAmt.revenuePaise,
                null,
                config.suspiciousRatioThreshold,
                currAmt.rawUnit,
              )
            : ''
        }`;

    findings.push({
      category: 'suspicious_financial_variation',
      status: 'needs_review',
      severity,
      variationKind,
      relatedFilingIds: [t.prevRec.id, t.currRec.id],
      relatedSourceIndices: [...t.prevRec.sourceIndices, ...t.currRec.sourceIndices],
      relatedFinancialYear: t.currFy,
      relatedFinancialYears: [t.prevFy, t.currFy],
      whatHappened: `Between FY ${t.prevFy} (${t.prevRec.id}) and FY ${t.currFy} (${t.currRec.id}), ${formatTransitionMetricsSummary(t)}, exceeding the ${config.suspiciousRatioThreshold}-times review threshold.`,
      whyItMatters: whyDetail,
      howItWasHandled: `Values and unit are shown as originally reported, absolute INR changes are retained, FY ${t.currFy} is flagged for review, and growth comparisons involving FY ${t.currFy} for ${suppressionTarget} are unavailable.`,
      requiresManualVerification: true,
    });
  }

  // 5. Potential loan chronology conflicts (matching normalized lender + exact INR amount)
  const loansByKey = new Map<string, NormalizedFilingRecord[]>();
  for (const rec of records) {
    if (rec.reconciliationStatus !== 'active') continue;
    if (rec.payload.kind !== 'loan_registered' && rec.payload.kind !== 'loan_repaid') continue;
    if (!rec.payload.amount) continue;
    const key = `${rec.payload.lenderNormalized}|${rec.payload.amount.paise.toString()}`;
    const bucket = loansByKey.get(key);
    if (bucket) bucket.push(rec);
    else loansByKey.set(key, [rec]);
  }

  for (const [, loanRecords] of [...loansByKey.entries()].sort(([a], [b]) =>
    a.localeCompare(b),
  )) {
    const sorted = [...loanRecords].sort((a, b) => {
      const dateCmp = compareIsoDates(a.filedDate, b.filedDate);
      if (dateCmp !== 0) return dateCmp;
      if (a.payload.kind !== b.payload.kind) {
        return a.payload.kind === 'loan_registered' ? -1 : 1;
      }
      return a.id.localeCompare(b.id);
    });

    const consumedIndices = new Set<number>();
    const unmatchedRegisteredIndices: number[] = [];

    for (let i = 0; i < sorted.length; i += 1) {
      if (consumedIndices.has(i)) continue;
      const rec = sorted[i];
      if (!rec) continue;
      if (rec.payload.kind === 'loan_registered') {
        unmatchedRegisteredIndices.push(i);
        continue;
      }
      if (rec.payload.kind !== 'loan_repaid' || !rec.payload.amount) continue;

      if (unmatchedRegisteredIndices.length > 0) {
        unmatchedRegisteredIndices.shift();
        continue;
      }

      let laterRegIdx = -1;
      for (let j = i + 1; j < sorted.length; j += 1) {
        if (consumedIndices.has(j)) continue;
        const candidate = sorted[j];
        if (candidate && candidate.payload.kind === 'loan_registered') {
          laterRegIdx = j;
          break;
        }
      }

      if (laterRegIdx !== -1) {
        consumedIndices.add(laterRegIdx);
        const regRec = sorted[laterRegIdx];
        if (!regRec || regRec.payload.kind !== 'loan_registered') continue;
        const daysDifference = diffIsoDays(rec.filedDate, regRec.filedDate);

        loanChronologyConflicts.push({
          lender: rec.payload.lender,
          amount: rec.payload.amount,
          repaidFilingId: rec.id,
          repaidFiledDate: rec.filedDate,
          registeredFilingId: regRec.id,
          registeredFiledDate: regRec.filedDate,
          daysDifference,
          sourceFilingIds: [rec.id, regRec.id].sort(),
        });

        findings.push({
          category: 'loan_chronology_conflict',
          status: 'needs_review',
          severity: 'high',
          relatedFilingIds: [rec.id, regRec.id],
          relatedSourceIndices: [...rec.sourceIndices, ...regRec.sourceIndices],
          relatedFinancialYear: rec.timelineFinancialYear,
          relatedFinancialYears: [rec.timelineFinancialYear, regRec.timelineFinancialYear].filter(
            (fy): fy is string => fy !== null,
          ),
          whatHappened: `A "Loan repaid" filing (${rec.id}, filed ${rec.filedDate}) precedes a "Loan registered" filing (${regRec.id}, filed ${regRec.filedDate}) by ${daysDifference} days for matching lender "${rec.payload.lender}" and amount ${formatInrExact(rec.payload.amount.paise)}.`,
          whyItMatters:
            'Because the dataset provides no unique loan identifier and only filing dates (not confirmed legal effective dates), it cannot be confirmed whether both filings refer to the same loan. If they do, the filing chronology is inverted.',
          howItWasHandled:
            'Preserved both records in filing-date order without reordering, assuming they represent the same facility, or inferring outstanding debt status.',
          requiresManualVerification: true,
        });
      } else {
        findings.push({
          category: 'unmatched_loan_repayment',
          status: 'unavailable_information',
          severity: 'info',
          relatedFilingIds: [rec.id],
          relatedSourceIndices: rec.sourceIndices,
          relatedFinancialYear: rec.timelineFinancialYear,
          relatedFinancialYears: rec.timelineFinancialYear ? [rec.timelineFinancialYear] : [],
          whatHappened: `Filing ${rec.id} ("Loan repaid", filed ${rec.filedDate}, lender "${rec.payload.lender}", ${formatInrExact(rec.payload.amount.paise)}) has no matching "Loan registered" record in this dataset.`,
          whyItMatters:
            'The originating registration filing may precede the dataset coverage or lack a matching identifier/amount.',
          howItWasHandled:
            'Retained the repayment filing without inferring historical or current debt balances.',
          requiresManualVerification: false,
        });
      }
    }
  }

  const suspiciousFinancialYears = new Set<string>([
    ...suspiciousRevenueYears,
    ...suspiciousProfitYears,
  ]);

  return {
    suspiciousRevenueYears,
    suspiciousProfitYears,
    suspiciousFinancialYears,
    loanChronologyConflicts,
    dataQuality: finalizeFindings(findings),
  };
}
