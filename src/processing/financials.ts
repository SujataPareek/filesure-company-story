import { compareIsoDates, parseFinancialYear } from './dates';
import {
  computePercentBigInt,
  createAggregateInrAmount,
  formatInrCompact,
  paiseToInrExactString,
  sumPaise,
} from './money';
import type {
  AccountsStatus,
  AnnualReturnStatus,
  CanonicalMonetaryUnit,
  ComparisonUnavailableReason,
  CoverageSummary,
  DataQualityFinding,
  DerivedSummaryMetrics,
  ExcludedAccountsSnapshot,
  FinancialYearMetrics,
  NonComparableReason,
  NormalizedFilingRecord,
  ProcessingNote,
  ProfitDirection,
  QuarantinedRecord,
  TimelineEntry,
  YoYComparison,
} from '../types/filings';

function classifyProfitDirection(paise: bigint): ProfitDirection {
  if (paise > 0n) return 'profit';
  if (paise < 0n) return 'loss';
  return 'breakeven';
}

function formatSignedInrExact(deltaPaise: bigint): string {
  const exact = paiseToInrExactString(deltaPaise);
  if (deltaPaise > 0n) return `+${exact}`;
  return exact;
}

function buildEmptyYoY(
  previousFinancialYear: string | null,
  reason: ComparisonUnavailableReason,
  sourceFilingIds: string[],
  previousPaise: bigint | null = null,
  currentPaise: bigint | null = null,
  absoluteChangePaise: bigint | null = null,
  description: string | null = null,
  nonComparable: {
    flag: boolean;
    reason: NonComparableReason | null;
    filingIds: string[];
  } = { flag: false, reason: null, filingIds: [] },
): YoYComparison {
  return {
    previousFinancialYear,
    previousPaise,
    currentPaise,
    absoluteChangePaise,
    absoluteChangeInrExact:
      absoluteChangePaise !== null ? formatSignedInrExact(absoluteChangePaise) : null,
    percentChange: null,
    percentUnavailableReason: reason,
    isPotentiallyNonComparable: nonComparable.flag,
    nonComparableReason: nonComparable.reason,
    nonComparableFilingIds: [...new Set(nonComparable.filingIds)].sort(),
    description,
    transitionType: null,
    sourceFilingIds: [...new Set(sourceFilingIds)].sort(),
  };
}

function resolvePartialComparability(
  prevYear: FinancialYearMetrics | null,
  currIsPartial: boolean,
  currPartialIds: readonly string[],
): { flag: boolean; reason: NonComparableReason | null; filingIds: string[] } {
  if (prevYear && prevYear.isPotentiallyPartialYear) {
    return {
      flag: true,
      reason: 'partial_previous_year_incorporation',
      filingIds: [...prevYear.partialYearFilingIds],
    };
  }
  if (currIsPartial) {
    return {
      flag: true,
      reason: 'partial_current_year_incorporation',
      filingIds: [...currPartialIds],
    };
  }
  return { flag: false, reason: null, filingIds: [] };
}

function computeRevenueYoY(
  prevYear: FinancialYearMetrics | null,
  currFy: string,
  currStatus: AccountsStatus,
  currPaise: bigint | null,
  currFilingId: string | null,
  currIsPartial: boolean,
  currPartialIds: readonly string[],
  suspiciousRevenueYears: ReadonlySet<string>,
): YoYComparison {
  if (!prevYear) {
    return buildEmptyYoY(
      null,
      'first_year_in_coverage',
      currFilingId ? [currFilingId] : [],
      null,
      currPaise,
      null,
      'First financial year in the supplied dataset.',
    );
  }

  const pairIds = [prevYear.activeAccountsFilingId, currFilingId].filter(
    (id): id is string => id !== null,
  );

  if (currStatus === 'conflict') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'conflict_current_year',
      [...pairIds, ...prevYear.conflictingAccountsFilingIds],
      prevYear.revenue?.paise ?? null,
      null,
      null,
      `Growth comparison unavailable because FY ${currFy} has conflicting Accounts filings.`,
    );
  }
  if (currStatus === 'invalid_unit') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_unit_current_year',
      pairIds,
      prevYear.revenue?.paise ?? null,
      null,
      null,
      `Growth comparison unavailable because FY ${currFy} has an unrecognized monetary unit.`,
    );
  }
  if (currStatus === 'invalid_record') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_record_current_year',
      pairIds,
      prevYear.revenue?.paise ?? null,
      null,
      null,
      `Growth comparison unavailable because Accounts filing(s) for FY ${currFy} were excluded due to invalid data.`,
    );
  }
  if (currStatus === 'missing' || currPaise === null) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'missing_current_year',
      pairIds,
      prevYear.revenue?.paise ?? null,
      null,
      null,
      `No Accounts filing reported for FY ${currFy}.`,
    );
  }
  if (prevYear.accountsStatus === 'conflict') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'conflict_previous_year',
      [...pairIds, ...prevYear.conflictingAccountsFilingIds],
      null,
      currPaise,
      null,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} has conflicting Accounts filings.`,
    );
  }
  if (prevYear.accountsStatus === 'invalid_unit') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_unit_previous_year',
      pairIds,
      null,
      currPaise,
      null,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} has an unrecognized monetary unit.`,
    );
  }
  if (prevYear.accountsStatus === 'invalid_record') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_record_previous_year',
      pairIds,
      null,
      currPaise,
      null,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} Accounts filing(s) were excluded due to invalid data.`,
    );
  }
  if (prevYear.accountsStatus === 'missing' || !prevYear.revenue) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'missing_previous_year',
      pairIds,
      null,
      currPaise,
      null,
      `Growth comparison unavailable because FY ${prevYear.financialYear} Accounts are not supplied.`,
    );
  }

  const prevPaise = prevYear.revenue.paise;
  const deltaPaise = currPaise - prevPaise;
  const absDeltaText = formatInrCompact(deltaPaise < 0n ? -deltaPaise : deltaPaise);
  const nonComparable = resolvePartialComparability(prevYear, currIsPartial, currPartialIds);

  if (suspiciousRevenueYears.has(currFy)) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'suspicious_current_year',
      pairIds,
      prevPaise,
      currPaise,
      deltaPaise,
      `Growth comparison unavailable because FY ${currFy} is flagged for review.`,
      nonComparable,
    );
  }
  if (suspiciousRevenueYears.has(prevYear.financialYear)) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'suspicious_previous_year',
      pairIds,
      prevPaise,
      currPaise,
      deltaPaise,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} is flagged for review.`,
      nonComparable,
    );
  }

  if (prevPaise === 0n) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'zero_baseline',
      pairIds,
      prevPaise,
      currPaise,
      deltaPaise,
      currPaise === 0n
        ? `Revenue remained ₹0 from FY ${prevYear.financialYear} to FY ${currFy}.`
        : `Revenue changed from ₹0 to ${formatInrCompact(currPaise)} (percentage growth undefined from zero baseline).`,
      nonComparable,
    );
  }

  if (prevPaise < 0n) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'negative_baseline',
      pairIds,
      prevPaise,
      currPaise,
      deltaPaise,
      `Revenue changed from ${formatInrCompact(prevPaise)} to ${formatInrCompact(currPaise)} (percentage growth withheld for negative baseline).`,
      nonComparable,
    );
  }

  const percent = computePercentBigInt(deltaPaise, prevPaise);
  const directionWord =
    deltaPaise > 0n ? 'increased by' : deltaPaise < 0n ? 'decreased by' : 'was unchanged at';

  const description =
    deltaPaise === 0n
      ? `Revenue ${directionWord} ${formatInrCompact(currPaise)}.`
      : nonComparable.flag
        ? `Revenue changed by ${absDeltaText} (${percent !== null && percent > 0 ? '+' : ''}${percent?.toFixed(2)}% vs FY ${prevYear.financialYear}; potentially non-comparable because Incorporation filing ${nonComparable.filingIds.join(', ')} falls after the start of ${
            nonComparable.reason === 'partial_previous_year_incorporation'
              ? `FY ${prevYear.financialYear}`
              : `FY ${currFy}`
          }).`
        : `Revenue ${directionWord} ${absDeltaText} (${percent !== null && percent > 0 ? '+' : ''}${percent?.toFixed(2)}%) compared to FY ${prevYear.financialYear}.`;

  return {
    previousFinancialYear: prevYear.financialYear,
    previousPaise: prevPaise,
    currentPaise: currPaise,
    absoluteChangePaise: deltaPaise,
    absoluteChangeInrExact: formatSignedInrExact(deltaPaise),
    percentChange: percent,
    percentUnavailableReason: null,
    isPotentiallyNonComparable: nonComparable.flag,
    nonComparableReason: nonComparable.reason,
    nonComparableFilingIds: [...new Set(nonComparable.filingIds)].sort(),
    description,
    transitionType: 'same_sign',
    sourceFilingIds: [...new Set(pairIds)].sort(),
  };
}

function computeProfitYoY(
  prevYear: FinancialYearMetrics | null,
  currFy: string,
  currStatus: AccountsStatus,
  currPaise: bigint | null,
  currFilingId: string | null,
  currIsPartial: boolean,
  currPartialIds: readonly string[],
  suspiciousProfitYears: ReadonlySet<string>,
): YoYComparison {
  if (!prevYear) {
    return buildEmptyYoY(
      null,
      'first_year_in_coverage',
      currFilingId ? [currFilingId] : [],
      null,
      currPaise,
      null,
      'First financial year in the supplied dataset.',
    );
  }

  const pairIds = [prevYear.activeAccountsFilingId, currFilingId].filter(
    (id): id is string => id !== null,
  );

  if (currStatus === 'conflict') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'conflict_current_year',
      [...pairIds, ...prevYear.conflictingAccountsFilingIds],
      prevYear.profit?.paise ?? null,
      null,
      null,
      `Growth comparison unavailable because FY ${currFy} has conflicting Accounts filings.`,
    );
  }
  if (currStatus === 'invalid_unit') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_unit_current_year',
      pairIds,
      prevYear.profit?.paise ?? null,
      null,
      null,
      `Growth comparison unavailable because FY ${currFy} has an unrecognized monetary unit.`,
    );
  }
  if (currStatus === 'invalid_record') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_record_current_year',
      pairIds,
      prevYear.profit?.paise ?? null,
      null,
      null,
      `Growth comparison unavailable because Accounts filing(s) for FY ${currFy} were excluded due to invalid data.`,
    );
  }
  if (currStatus === 'missing' || currPaise === null) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'missing_current_year',
      pairIds,
      prevYear.profit?.paise ?? null,
      null,
      null,
      `No Accounts filing reported for FY ${currFy}.`,
    );
  }
  if (prevYear.accountsStatus === 'conflict') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'conflict_previous_year',
      [...pairIds, ...prevYear.conflictingAccountsFilingIds],
      null,
      currPaise,
      null,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} has conflicting Accounts filings.`,
    );
  }
  if (prevYear.accountsStatus === 'invalid_unit') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_unit_previous_year',
      pairIds,
      null,
      currPaise,
      null,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} has an unrecognized monetary unit.`,
    );
  }
  if (prevYear.accountsStatus === 'invalid_record') {
    return buildEmptyYoY(
      prevYear.financialYear,
      'invalid_record_previous_year',
      pairIds,
      null,
      currPaise,
      null,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} Accounts filing(s) were excluded due to invalid data.`,
    );
  }
  if (prevYear.accountsStatus === 'missing' || !prevYear.profit) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'missing_previous_year',
      pairIds,
      null,
      currPaise,
      null,
      `Growth comparison unavailable because FY ${prevYear.financialYear} Accounts are not supplied.`,
    );
  }

  const prevPaise = prevYear.profit.paise;
  const deltaPaise = currPaise - prevPaise;
  const absDeltaText = formatInrCompact(deltaPaise < 0n ? -deltaPaise : deltaPaise);
  const absPrevText = formatInrCompact(prevPaise < 0n ? -prevPaise : prevPaise);
  const absCurrText = formatInrCompact(currPaise < 0n ? -currPaise : currPaise);
  const nonComparable = resolvePartialComparability(prevYear, currIsPartial, currPartialIds);

  if (suspiciousProfitYears.has(currFy)) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'suspicious_current_year',
      pairIds,
      prevPaise,
      currPaise,
      deltaPaise,
      `Growth comparison unavailable because FY ${currFy} is flagged for review.`,
      nonComparable,
    );
  }
  if (suspiciousProfitYears.has(prevYear.financialYear)) {
    return buildEmptyYoY(
      prevYear.financialYear,
      'suspicious_previous_year',
      pairIds,
      prevPaise,
      currPaise,
      deltaPaise,
      `Growth comparison unavailable because prior year FY ${prevYear.financialYear} is flagged for review.`,
      nonComparable,
    );
  }

  const prevDir = classifyProfitDirection(prevPaise);
  const currDir = classifyProfitDirection(currPaise);

  if (prevDir === 'loss' && currDir === 'profit') {
    return {
      ...buildEmptyYoY(
        prevYear.financialYear,
        'profit_loss_swing',
        pairIds,
        prevPaise,
        currPaise,
        deltaPaise,
        `Swung from a loss of ${absPrevText} to a profit of ${absCurrText} (an improvement of ${absDeltaText}).`,
        nonComparable,
      ),
      transitionType: 'loss_to_profit',
    };
  }
  if (prevDir === 'profit' && currDir === 'loss') {
    return {
      ...buildEmptyYoY(
        prevYear.financialYear,
        'profit_loss_swing',
        pairIds,
        prevPaise,
        currPaise,
        deltaPaise,
        `Swung from a profit of ${absPrevText} to a loss of ${absCurrText} (a decline of ${absDeltaText}).`,
        nonComparable,
      ),
      transitionType: 'profit_to_loss',
    };
  }
  if (prevDir === 'loss' && currDir === 'loss') {
    const verb =
      deltaPaise > 0n
        ? `Loss narrowed from ${absPrevText} to ${absCurrText} (an improvement of ${absDeltaText}).`
        : deltaPaise < 0n
          ? `Loss widened from ${absPrevText} to ${absCurrText} (a decline of ${absDeltaText}).`
          : `Loss remained unchanged at ${absCurrText}.`;
    return {
      ...buildEmptyYoY(
        prevYear.financialYear,
        'loss_to_loss',
        pairIds,
        prevPaise,
        currPaise,
        deltaPaise,
        verb,
        nonComparable,
      ),
      transitionType: 'same_sign',
    };
  }
  if (prevDir === 'breakeven') {
    const transitionType =
      currDir === 'profit'
        ? 'breakeven_to_profit'
        : currDir === 'loss'
          ? 'breakeven_to_loss'
          : 'same_sign';
    const desc =
      currDir === 'profit'
        ? `Moved from breakeven (₹0) to a profit of ${absCurrText}.`
        : currDir === 'loss'
          ? `Moved from breakeven (₹0) to a loss of ${absCurrText}.`
          : 'Profit remained at breakeven (₹0).';
    return {
      ...buildEmptyYoY(
        prevYear.financialYear,
        'zero_baseline',
        pairIds,
        prevPaise,
        currPaise,
        deltaPaise,
        desc,
        nonComparable,
      ),
      transitionType,
    };
  }
  if (currDir === 'breakeven') {
    const transitionType =
      prevDir === 'profit' ? 'profit_to_breakeven' : 'loss_to_breakeven';
    const desc =
      prevDir === 'profit'
        ? `Moved from a profit of ${absPrevText} to breakeven (₹0, a change of -${absDeltaText}).`
        : `Moved from a loss of ${absPrevText} to breakeven (₹0, an improvement of ${absDeltaText}).`;
    return {
      ...buildEmptyYoY(
        prevYear.financialYear,
        'profit_loss_swing',
        pairIds,
        prevPaise,
        currPaise,
        deltaPaise,
        desc,
        nonComparable,
      ),
      transitionType,
    };
  }

  const percent = computePercentBigInt(deltaPaise, prevPaise);
  const directionWord =
    deltaPaise > 0n ? 'increased by' : deltaPaise < 0n ? 'decreased by' : 'was unchanged at';
  const description =
    deltaPaise === 0n
      ? `Profit ${directionWord} ${absCurrText}.`
      : nonComparable.flag
        ? `Profit changed by ${absDeltaText} (${percent !== null && percent > 0 ? '+' : ''}${percent?.toFixed(2)}% vs FY ${prevYear.financialYear}; potentially non-comparable because Incorporation filing ${nonComparable.filingIds.join(', ')} falls after the start of ${
            nonComparable.reason === 'partial_previous_year_incorporation'
              ? `FY ${prevYear.financialYear}`
              : `FY ${currFy}`
          }).`
        : `Profit ${directionWord} ${absDeltaText} (${percent !== null && percent > 0 ? '+' : ''}${percent?.toFixed(2)}%) compared to FY ${prevYear.financialYear}.`;

  return {
    previousFinancialYear: prevYear.financialYear,
    previousPaise: prevPaise,
    currentPaise: currPaise,
    absoluteChangePaise: deltaPaise,
    absoluteChangeInrExact: formatSignedInrExact(deltaPaise),
    percentChange: percent,
    percentUnavailableReason: null,
    isPotentiallyNonComparable: nonComparable.flag,
    nonComparableReason: nonComparable.reason,
    nonComparableFilingIds: [...new Set(nonComparable.filingIds)].sort(),
    description,
    transitionType: 'same_sign',
    sourceFilingIds: [...new Set(pairIds)].sort(),
  };
}

function buildExcludedSnapshot(
  q: QuarantinedRecord,
  findings: readonly DataQualityFinding[],
): ExcludedAccountsSnapshot {
  const orig = q.originalValues;
  const origUnit = orig?.unit ?? null;
  const relatedIssueIds = findings
    .filter((f) => f.relatedSourceIndices.includes(q.sourceIndex))
    .map((f) => f.id)
    .sort();
  return {
    filingId: q.filingId,
    sourceIndex: q.sourceIndex,
    rawFiled: orig?.filed ?? null,
    originalUnit: origUnit,
    originalRevenue:
      orig?.revenue !== undefined ? { value: orig.revenue, unit: origUnit } : null,
    originalProfit:
      orig?.profit !== undefined ? { value: orig.profit, unit: origUnit } : null,
    issueCategory: q.issueCategory,
    reasons: [...q.reasons],
    explanation: `Accounts filing ${q.filingId ?? `at row ${q.sourceIndex}`} was excluded from trusted chronology and calculations: ${q.reasons.join('; ')}. Original reported values are preserved for inspection.`,
    relatedIssueIds,
  };
}

/**
 * Generates structured informational processing notes (separate from warnings/anomalies).
 */
function buildProcessingNotes(
  records: readonly NormalizedFilingRecord[],
  financialYears: readonly FinancialYearMetrics[],
): ProcessingNote[] {
  const notes: ProcessingNote[] = [];
  let seq = 1;
  const nextId = () => `NOTE-${String(seq++).padStart(3, '0')}`;

  // 1. Monetary unit standardization transparency note (when Accounts use multiple supported units)
  const accountsUnitsOrder: CanonicalMonetaryUnit[] = ['rupees', 'lakhs', 'crores'];
  const unitsSeen = new Set<CanonicalMonetaryUnit>();
  const activeUnitsSeen = new Set<CanonicalMonetaryUnit>();
  const unitYears = new Set<string>();
  const unitFilingIds = new Set<string>();

  for (const rec of records) {
    if (rec.payload.kind !== 'accounts' || !rec.payload.unitValid || !rec.payload.revenue) {
      continue;
    }
    unitsSeen.add(rec.payload.revenue.canonicalUnit);
    if (rec.reconciliationStatus === 'active') {
      activeUnitsSeen.add(rec.payload.revenue.canonicalUnit);
    }
    if (rec.explicitFinancialYear) unitYears.add(rec.explicitFinancialYear);
    unitFilingIds.add(rec.id);
  }

  if (unitsSeen.size > 1) {
    const orderedUnits = accountsUnitsOrder.filter((u) => unitsSeen.has(u));
    const orderedActiveUnits = accountsUnitsOrder.filter((u) => activeUnitsSeen.has(u));
    notes.push({
      id: nextId(),
      category: 'monetary_unit_standardization',
      title: 'Monetary units standardized to INR',
      explanation: `Accounts filings use ${orderedUnits.length} supported monetary units (${orderedUnits.join(', ')}). All monetary figures were converted into INR for reliable year-by-year comparison. Every originally reported value and unit remains available for inspection.`,
      details: {
        unitsEncountered: orderedUnits,
        activeUnitsEncountered: orderedActiveUnits,
        normalizedCurrency: 'INR',
      },
      relatedFinancialYears: [...unitYears].sort(),
      sourceFilingIds: [...unitFilingIds].sort(),
    });
  }

  // 2. Potentially partial first reporting period comparability note
  for (const fy of financialYears) {
    if (!fy.isPotentiallyPartialYear || fy.partialYearFilingIds.length === 0) continue;
    const incFiling = records.find(
      (r) =>
        fy.partialYearFilingIds.includes(r.id) && r.payload.kind === 'incorporation',
    );
    const filedDateText = incFiling ? incFiling.filedDate : 'after year start';
    const nextFy = financialYears.find((y) => y.startYear === fy.startYear + 1);
    const affectedYears = nextFy
      ? [fy.financialYear, nextFy.financialYear]
      : [fy.financialYear];
    const nextClause =
      nextFy && nextFy.yoyRevenue.isPotentiallyNonComparable && nextFy.yoyRevenue.percentChange !== null
        ? ` The following year's revenue comparison (FY ${nextFy.financialYear}: ${nextFy.yoyRevenue.percentChange > 0 ? '+' : ''}${nextFy.yoyRevenue.percentChange.toFixed(2)}%) is retained mathematically but marked as potentially non-comparable rather than presented as an ordinary growth highlight.`
        : '';

    notes.push({
      id: nextId(),
      category: 'partial_first_reporting_period',
      title: `Potentially partial reporting period (FY ${fy.financialYear})`,
      explanation: `Incorporation filing ${fy.partialYearFilingIds.join(', ')} (filed ${filedDateText}) falls after the start of FY ${fy.financialYear} (${fy.startYear}-04-01), so FY ${fy.financialYear} may cover a partial reporting period. The filing date does not prove when commercial operations began.${nextClause}`,
      details: {
        incorporationFilingDate: filedDateText,
        financialYearStartDate: `${fy.startYear}-04-01`,
      },
      relatedFinancialYears: affectedYears,
      sourceFilingIds: [...fy.partialYearFilingIds].sort(),
    });
  }

  return notes;
}

export interface FinancialComputationResult {
  coverage: CoverageSummary;
  summary: DerivedSummaryMetrics;
  financialYears: FinancialYearMetrics[];
  processingNotes: ProcessingNote[];
}

/**
 * Stage 5: Compute continuous FY financial metrics, YoY growth (with suppression & comparability rules),
 * margins, shareholder counts, coverage statistics, separated traceability, and processing notes.
 */
export function buildFinancialYearMetrics(
  records: readonly NormalizedFilingRecord[],
  coverageYears: readonly string[],
  timelineTruncated: boolean,
  timelineEntries: readonly TimelineEntry[],
  suspiciousRevenueYears: ReadonlySet<string>,
  suspiciousProfitYears: ReadonlySet<string>,
  findings: readonly DataQualityFinding[],
  quarantinedRecords: readonly QuarantinedRecord[] = [],
): FinancialComputationResult {
  const accountsByFy = new Map<string, NormalizedFilingRecord[]>();
  const annualReturnsByFy = new Map<string, NormalizedFilingRecord[]>();
  const eventsByFy = new Map<string, TimelineEntry[]>();
  const midYearIncorporationsByFy = new Map<string, NormalizedFilingRecord[]>();
  const quarantinedAccountsByFy = new Map<string, QuarantinedRecord[]>();
  const quarantinedAnnualReturnsByFy = new Map<string, QuarantinedRecord[]>();

  for (const rec of records) {
    if (rec.payload.kind === 'accounts' && rec.explicitFinancialYear) {
      const bucket = accountsByFy.get(rec.explicitFinancialYear);
      if (bucket) bucket.push(rec);
      else accountsByFy.set(rec.explicitFinancialYear, [rec]);
    }
    if (rec.payload.kind === 'annual_return' && rec.explicitFinancialYear) {
      const bucket = annualReturnsByFy.get(rec.explicitFinancialYear);
      if (bucket) bucket.push(rec);
      else annualReturnsByFy.set(rec.explicitFinancialYear, [rec]);
    }
    if (
      rec.payload.kind === 'incorporation' &&
      rec.reconciliationStatus === 'active' &&
      rec.timelineFinancialYear
    ) {
      const parsedFy = parseFinancialYear(rec.timelineFinancialYear);
      if (parsedFy.valid) {
        const fyStartIso = `${String(parsedFy.startYear).padStart(4, '0')}-04-01`;
        if (compareIsoDates(rec.filedDate, fyStartIso) > 0) {
          const bucket = midYearIncorporationsByFy.get(rec.timelineFinancialYear);
          if (bucket) bucket.push(rec);
          else midYearIncorporationsByFy.set(rec.timelineFinancialYear, [rec]);
        }
      }
    }
  }

  for (const q of quarantinedRecords) {
    if (!q.financialYear) continue;
    const parsedFy = parseFinancialYear(q.financialYear);
    if (!parsedFy.valid) continue;
    const formLower = q.form?.trim().toLowerCase();
    if (formLower === 'accounts') {
      const bucket = quarantinedAccountsByFy.get(parsedFy.normalized);
      if (bucket) bucket.push(q);
      else quarantinedAccountsByFy.set(parsedFy.normalized, [q]);
    } else if (formLower === 'annual return') {
      const bucket = quarantinedAnnualReturnsByFy.get(parsedFy.normalized);
      if (bucket) bucket.push(q);
      else quarantinedAnnualReturnsByFy.set(parsedFy.normalized, [q]);
    }
  }

  for (const entry of timelineEntries) {
    if (!entry.timelineFinancialYear) continue;
    const bucket = eventsByFy.get(entry.timelineFinancialYear);
    if (bucket) bucket.push(entry);
    else eventsByFy.set(entry.timelineFinancialYear, [entry]);
  }

  const financialYears: FinancialYearMetrics[] = [];

  for (const fy of coverageYears) {
    const startYear = Number(fy.slice(0, 4));
    const fyAccounts = accountsByFy.get(fy) ?? [];
    const fyQuarantinedAccounts = quarantinedAccountsByFy.get(fy) ?? [];

    const activeAccounts = fyAccounts.filter((r) => r.reconciliationStatus === 'active');
    const supersededAccounts = fyAccounts.filter((r) => r.reconciliationStatus === 'superseded');
    const conflictingAccounts = fyAccounts.filter((r) => r.reconciliationStatus === 'conflict');
    const quarantinedInNormalized = fyAccounts.filter(
      (r) => r.reconciliationStatus === 'quarantined',
    );

    const excludedAccountsRecords: ExcludedAccountsSnapshot[] = [
      ...fyQuarantinedAccounts.map((q) => buildExcludedSnapshot(q, findings)),
      ...quarantinedInNormalized.map((rec) => {
        const relatedIssueIds = findings
          .filter((f) => f.relatedFilingIds.includes(rec.id))
          .map((f) => f.id)
          .sort();
        const origUnit = rec.originalValues.unit ?? null;
        return {
          filingId: rec.id,
          sourceIndex: rec.sourceIndices[0] ?? -1,
          rawFiled: rec.originalValues.filed,
          originalUnit: origUnit,
          originalRevenue:
            rec.originalValues.revenue !== undefined
              ? { value: rec.originalValues.revenue, unit: origUnit }
              : null,
          originalProfit:
            rec.originalValues.profit !== undefined
              ? { value: rec.originalValues.profit, unit: origUnit }
              : null,
          issueCategory: 'unknown_monetary_unit' as const,
          reasons: [rec.statusReason ?? 'Excluded from active calculations.'],
          explanation:
            rec.statusReason ??
            `Accounts filing ${rec.id} was excluded from active calculations while preserving original values.`,
          relatedIssueIds,
        };
      }),
    ];

    let accountsStatus: AccountsStatus = 'missing';
    let activeRec: NormalizedFilingRecord | null = null;

    if (conflictingAccounts.length > 0) {
      accountsStatus = 'conflict';
    } else if (activeAccounts.length === 1) {
      const candidate = activeAccounts[0] ?? null;
      if (candidate && candidate.payload.kind === 'accounts') {
        activeRec = candidate;
        if (!candidate.payload.unitValid) {
          accountsStatus = 'invalid_unit';
        } else if (
          supersededAccounts.length > 0 ||
          candidate.payload.isExplicitRevision
        ) {
          accountsStatus = 'revised';
        } else {
          accountsStatus = 'reported';
        }
      }
    } else if (activeAccounts.length > 1) {
      accountsStatus = 'conflict';
    } else if (excludedAccountsRecords.length > 0) {
      accountsStatus = 'invalid_record';
    }

    const revenue =
      activeRec && activeRec.payload.kind === 'accounts' && activeRec.payload.unitValid
        ? activeRec.payload.revenue
        : null;
    const profit =
      activeRec && activeRec.payload.kind === 'accounts' && activeRec.payload.unitValid
        ? activeRec.payload.profit
        : null;

    const originalRevenue =
      activeRec &&
      activeRec.originalValues.revenue !== undefined &&
      activeRec.originalValues.unit !== undefined
        ? { value: activeRec.originalValues.revenue, unit: activeRec.originalValues.unit }
        : null;
    const originalProfit =
      activeRec &&
      activeRec.originalValues.profit !== undefined &&
      activeRec.originalValues.unit !== undefined
        ? { value: activeRec.originalValues.profit, unit: activeRec.originalValues.unit }
        : null;

    const profitDirection = profit ? classifyProfitDirection(profit.paise) : null;

    let profitMarginPercent: number | null = null;
    let profitMarginUnavailableReason: FinancialYearMetrics['profitMarginUnavailableReason'] = null;
    if (accountsStatus === 'missing') {
      profitMarginUnavailableReason = 'missing_accounts';
    } else if (accountsStatus === 'conflict') {
      profitMarginUnavailableReason = 'conflict';
    } else if (accountsStatus === 'invalid_unit') {
      profitMarginUnavailableReason = 'invalid_unit';
    } else if (accountsStatus === 'invalid_record') {
      profitMarginUnavailableReason = 'invalid_record';
    } else if (!revenue || !profit) {
      profitMarginUnavailableReason = 'missing_accounts';
    } else if (revenue.paise === 0n) {
      profitMarginUnavailableReason = 'zero_revenue';
    } else if (revenue.paise < 0n) {
      profitMarginUnavailableReason = 'negative_revenue';
    } else {
      profitMarginPercent = computePercentBigInt(profit.paise, revenue.paise);
    }

    const partialIncs = midYearIncorporationsByFy.get(fy) ?? [];
    const isPotentiallyPartialYear = partialIncs.length > 0;
    const partialYearFilingIds = partialIncs.map((r) => r.id).sort();

    const prevYear =
      financialYears.length > 0 ? (financialYears[financialYears.length - 1] ?? null) : null;

    const yoyRevenue = computeRevenueYoY(
      prevYear,
      fy,
      accountsStatus,
      revenue?.paise ?? null,
      activeRec?.id ?? null,
      isPotentiallyPartialYear,
      partialYearFilingIds,
      suspiciousRevenueYears,
    );
    const yoyProfit = computeProfitYoY(
      prevYear,
      fy,
      accountsStatus,
      profit?.paise ?? null,
      activeRec?.id ?? null,
      isPotentiallyPartialYear,
      partialYearFilingIds,
      suspiciousProfitYears,
    );

    // Annual return status
    const fyArs = annualReturnsByFy.get(fy) ?? [];
    const fyQuarantinedArs = quarantinedAnnualReturnsByFy.get(fy) ?? [];
    const activeArs = fyArs.filter((r) => r.reconciliationStatus === 'active');
    const conflictedArs = fyArs.filter((r) => r.reconciliationStatus === 'conflict');
    let annualReturnStatus: AnnualReturnStatus = 'missing';
    let annualReturnFilingId: string | null = null;
    let shareholders: number | null = null;

    if (conflictedArs.length > 0 || activeArs.length > 1) {
      annualReturnStatus = 'conflict';
    } else if (activeArs.length === 1) {
      const ar = activeArs[0];
      if (ar && ar.payload.kind === 'annual_return') {
        annualReturnStatus = 'present';
        annualReturnFilingId = ar.id;
        shareholders = ar.payload.shareholders;
      }
    } else if (fyQuarantinedArs.length > 0) {
      annualReturnStatus = 'invalid_record';
    }

    const fyEvents = eventsByFy.get(fy) ?? [];
    const corporateEventFilingIds = [
      ...new Set(
        fyEvents
          .filter((e) => {
            const lower = e.form.trim().toLowerCase();
            return lower !== 'accounts' && lower !== 'annual return';
          })
          .map((e) => e.filingId),
      ),
    ].sort();

    const supersededAccountsFilingIds = supersededAccounts.map((r) => r.id).sort();
    const conflictingAccountsFilingIds = conflictingAccounts.map((r) => r.id).sort();
    const excludedAccountsFilingIds = [
      ...new Set(
        excludedAccountsRecords
          .map((e) => e.filingId)
          .filter((id): id is string => id !== null),
      ),
    ].sort();

    const warningIssueIds = findings
      .filter(
        (f) =>
          f.relatedFinancialYear === fy ||
          (f.relatedFinancialYears.includes(fy) && f.status !== 'auto_resolved'),
      )
      .map((f) => f.id)
      .sort();

    const sourceIds = new Set<string>();
    for (const r of fyAccounts) sourceIds.add(r.id);
    for (const r of fyArs) sourceIds.add(r.id);
    for (const e of fyEvents) sourceIds.add(e.filingId);
    for (const id of excludedAccountsFilingIds) sourceIds.add(id);

    financialYears.push({
      financialYear: fy,
      startYear,
      label: `FY ${fy}`,
      accountsStatus,
      activeAccountsFilingId: activeRec?.id ?? null,
      activeAccountsFiledDate: activeRec?.filedDate ?? null,
      supersededAccountsFilingIds,
      conflictingAccountsFilingIds,
      excludedAccountsRecords,
      originalRevenue,
      originalProfit,
      revenue,
      profit,
      profitDirection,
      profitMarginPercent,
      profitMarginUnavailableReason,
      isPotentiallyPartialYear,
      partialYearReason: isPotentiallyPartialYear ? 'incorporation_after_fy_start' : null,
      partialYearFilingIds,
      yoyRevenue,
      yoyProfit,
      annualReturnStatus,
      annualReturnFilingId,
      shareholders,
      events: fyEvents,
      hasSuspiciousVariation: suspiciousRevenueYears.has(fy) || suspiciousProfitYears.has(fy),
      hasConflict: accountsStatus === 'conflict' || annualReturnStatus === 'conflict',
      warningIssueIds,
      traceability: {
        selectedAccountsFilingId: activeRec?.id ?? null,
        supersededAccountsFilingIds,
        conflictingAccountsFilingIds,
        excludedAccountsFilingIds,
        annualReturnFilingId,
        corporateEventFilingIds,
      },
      sourceFilingIds: [...sourceIds].sort(),
    });
  }

  const reportedAccountsYears = financialYears
    .filter((y) => y.accountsStatus === 'reported' || y.accountsStatus === 'revised')
    .map((y) => y.financialYear);
  const missingAccountsYears = financialYears
    .filter((y) => y.accountsStatus === 'missing')
    .map((y) => y.financialYear);
  const invalidAccountsYears = financialYears
    .filter((y) => y.accountsStatus === 'invalid_record' || y.accountsStatus === 'invalid_unit')
    .map((y) => y.financialYear);
  const conflictingAccountsYears = financialYears
    .filter((y) => y.accountsStatus === 'conflict')
    .map((y) => y.financialYear);
  const revisedAccountsYears = financialYears
    .filter((y) => y.accountsStatus === 'revised')
    .map((y) => y.financialYear);
  const suspiciousAccountsYears = financialYears
    .filter((y) => y.hasSuspiciousVariation)
    .map((y) => y.financialYear);
  const partialReportingYears = financialYears
    .filter((y) => y.isPotentiallyPartialYear)
    .map((y) => y.financialYear);
  const annualReturnYears = financialYears
    .filter((y) => y.annualReturnStatus === 'present')
    .map((y) => y.financialYear);
  const missingAnnualReturnYears = financialYears
    .filter((y) => y.annualReturnStatus === 'missing')
    .map((y) => y.financialYear);
  const invalidAnnualReturnYears = financialYears
    .filter((y) => y.annualReturnStatus === 'invalid_record')
    .map((y) => y.financialYear);

  const coverage: CoverageSummary = {
    startFinancialYear: coverageYears[0] ?? null,
    endFinancialYear: coverageYears[coverageYears.length - 1] ?? null,
    totalYears: coverageYears.length,
    timelineTruncated,
    reportedAccountsYears,
    missingAccountsYears,
    invalidAccountsYears,
    conflictingAccountsYears,
    revisedAccountsYears,
    suspiciousAccountsYears,
    partialReportingYears,
    annualReturnYears,
    missingAnnualReturnYears,
    invalidAnnualReturnYears,
  };

  const latestAccounts = [...financialYears]
    .reverse()
    .find((y) => y.revenue !== null && y.profit !== null);

  const lossYears = financialYears
    .filter((y) => y.profitDirection === 'loss')
    .map((y) => y.financialYear);
  const profitYears = financialYears
    .filter((y) => y.profitDirection === 'profit')
    .map((y) => y.financialYear);
  const breakevenYears = financialYears
    .filter((y) => y.profitDirection === 'breakeven')
    .map((y) => y.financialYear);
  const zeroRevenueYears = financialYears
    .filter((y) => y.revenue !== null && y.revenue.paise === 0n)
    .map((y) => y.financialYear);

  const allotments = records.filter(
    (r) =>
      r.reconciliationStatus === 'active' &&
      r.payload.kind === 'share_allotment' &&
      r.payload.raised !== null,
  );
  const totalShareAllotmentRaised =
    allotments.length > 0
      ? createAggregateInrAmount(
          sumPaise(
            allotments.map((r) =>
              r.payload.kind === 'share_allotment' && r.payload.raised
                ? r.payload.raised.paise
                : 0n,
            ),
          ),
        )
      : null;

  const incorporations = records
    .filter(
      (r) =>
        r.reconciliationStatus === 'active' &&
        r.payload.kind === 'incorporation' &&
        r.payload.capital !== null,
    )
    .sort((a, b) => compareIsoDates(a.filedDate, b.filedDate));
  const firstInc = incorporations[0];
  const incorporationCapital =
    firstInc && firstInc.payload.kind === 'incorporation' ? firstInc.payload.capital : null;

  const latestShareholderYear = [...financialYears]
    .reverse()
    .find((y) => y.annualReturnStatus === 'present' && y.shareholders !== null);

  const summary: DerivedSummaryMetrics = {
    latestReportedAccountsYear: latestAccounts?.financialYear ?? null,
    latestReportedRevenue: latestAccounts?.revenue ?? null,
    latestReportedProfit: latestAccounts?.profit ?? null,
    latestReportedFilingId: latestAccounts?.activeAccountsFilingId ?? null,
    lossYears,
    profitYears,
    breakevenYears,
    zeroRevenueYears,
    totalShareAllotmentRaised,
    shareAllotmentFilingIds: allotments.map((r) => r.id).sort(),
    incorporationCapital,
    incorporationFilingIds: incorporations.map((r) => r.id).sort(),
    latestShareholdersCount: latestShareholderYear?.shareholders ?? null,
    latestShareholdersYear: latestShareholderYear?.financialYear ?? null,
    latestShareholdersFilingId: latestShareholderYear?.annualReturnFilingId ?? null,
  };

  const processingNotes = buildProcessingNotes(records, financialYears);

  return { coverage, summary, financialYears, processingNotes };
}
