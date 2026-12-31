import {
  absBigInt,
  computePercentBigInt,
  formatInrCompact,
  formatInrExact,
  paiseToInrExactString,
} from '../processing/money';
import type {
  AccountsStatus,
  DataQualityCategory,
  DataQualityFinding,
  DataQualityStatus,
  FinancialYearMetrics,
  NormalizedFilingRecord,
  ProcessedCompanyReport,
  QuarantinedRecord,
  ReconciliationStatus,
} from '../types/filings';

/* -------------------------------------------------------------------------- */
/* Business-friendly labels (never leak internal enum snake_case to users)    */
/* -------------------------------------------------------------------------- */

export const CATEGORY_LABELS: Readonly<Record<DataQualityCategory, string>> = {
  invalid_input: 'Unreadable input file',
  empty_dataset: 'No filings provided',
  malformed_record: 'Incomplete or malformed filing',
  invalid_date: 'Invalid filing date',
  invalid_financial_year: 'Invalid financial year',
  unknown_monetary_unit: 'Unrecognized monetary unit',
  sub_paisa_precision: 'Sub-paisa rounding',
  duplicate_record: 'Duplicate filing merged',
  date_format_normalized: 'Date format standardized',
  conflicting_filing_id: 'Conflicting duplicate filing ID',
  revised_filing: 'Revised accounts applied',
  orphan_revised_filing: 'Revision without prior statement',
  multiple_accounts_without_revision: 'Multiple unrevised accounts',
  ambiguous_revision: 'Unclear revision sequence',
  missing_accounts_year: 'Missing financial accounts',
  incomplete_annual_return_coverage: 'Incomplete annual return coverage',
  suspicious_financial_variation: 'Unusual year-to-year change',
  loan_chronology_conflict: 'Loan filing sequence mismatch',
  unmatched_loan_repayment: 'Repayment without prior registration',
  zero_revenue: 'Zero reported revenue',
  negative_revenue: 'Negative reported revenue',
  unrecognized_form_type: 'Other filing form preserved',
  timeline_cap_exceeded: 'Reporting span limit reached',
};

export const DQ_STATUS_LABELS: Readonly<Record<DataQualityStatus, string>> = {
  needs_review: 'Needs review',
  unavailable_information: 'Information unavailable',
  auto_resolved: 'Automatically handled',
};

export const ACCOUNTS_STATUS_LABELS: Readonly<Record<AccountsStatus, string>> = {
  reported: 'Reported',
  revised: 'Revised',
  missing: 'Not supplied',
  conflict: 'Conflict',
  invalid_unit: 'Unrecognized unit',
  invalid_record: 'Excluded (invalid data)',
};

export const RECONCILIATION_STATUS_LABELS: Readonly<Record<ReconciliationStatus, string>> = {
  active: 'Active',
  superseded: 'Superseded',
  conflict: 'Needs review (conflict)',
  quarantined: 'Excluded',
};

export function getCategoryLabel(category: DataQualityCategory): string {
  return CATEGORY_LABELS[category] ?? 'Data quality note';
}

export function getStatusLabel(status: DataQualityStatus): string {
  return DQ_STATUS_LABELS[status] ?? 'Note';
}

export function getAccountsStatusLabel(status: AccountsStatus): string {
  return ACCOUNTS_STATUS_LABELS[status] ?? 'Unavailable';
}

export function getReconciliationStatusLabel(status: ReconciliationStatus): string {
  return RECONCILIATION_STATUS_LABELS[status] ?? status;
}

/* -------------------------------------------------------------------------- */
/* Currency & date display formatting                                         */
/* -------------------------------------------------------------------------- */

export type ChartScale = 'crores' | 'lakhs' | 'rupees';

export interface ChartScaleMeta {
  scale: ChartScale;
  divisor: number;
  axisLabel: string;
  shortSuffix: string;
}

export function pickChartScale(financialYears: readonly FinancialYearMetrics[]): ChartScaleMeta {
  let maxAbsPaise = 0n;
  for (const fy of financialYears) {
    if (fy.revenue) {
      const a = absBigInt(fy.revenue.paise);
      if (a > maxAbsPaise) maxAbsPaise = a;
    }
    if (fy.profit) {
      const a = absBigInt(fy.profit.paise);
      if (a > maxAbsPaise) maxAbsPaise = a;
    }
  }

  if (maxAbsPaise >= 1_000_000_000n) {
    return { scale: 'crores', divisor: 10_000_000, axisLabel: 'INR (crores)', shortSuffix: 'Cr' };
  }
  if (maxAbsPaise >= 10_000_000n) {
    return { scale: 'lakhs', divisor: 100_000, axisLabel: 'INR (lakhs)', shortSuffix: 'L' };
  }
  return { scale: 'rupees', divisor: 1, axisLabel: 'INR (₹)', shortSuffix: '' };
}

/**
 * Safe boundary conversion from exact BigInt paise to chart-plottable number.
 * Financial calculations NEVER use this value; exact display strings stay derived from BigInt paise.
 */
export function paiseToChartNumber(paise: bigint, scale: ChartScaleMeta): number {
  const exactInr = Number(paiseToInrExactString(paise));
  if (!Number.isFinite(exactInr)) return 0;
  return exactInr / scale.divisor;
}

/**
 * Compact headline currency string using Indian Cr / lakh / ₹ notation.
 * Always keeps negative sign explicit.
 */
export function formatCurrencyShort(paise: bigint): string {
  if (paise === 0n) return '₹0';
  const isNegative = paise < 0n;
  const abs = isNegative ? -paise : paise;
  const sign = isNegative ? '−' : '';

  if (abs >= 1_000_000_000n) {
    const scaled = roundDivHalfAway(abs * 100n, 1_000_000_000n);
    const whole = (scaled / 100n).toString();
    const frac = (scaled % 100n).toString().padStart(2, '0');
    return `${sign}₹${formatIndianDigits(whole)}.${frac} Cr`;
  }
  if (abs >= 10_000_000n) {
    const scaled = roundDivHalfAway(abs * 100n, 10_000_000n);
    const whole = (scaled / 100n).toString();
    const frac = (scaled % 100n).toString().padStart(2, '0');
    return `${sign}₹${formatIndianDigits(whole)}.${frac} L`;
  }
  return formatInrExact(paise).replace('-', '−');
}

export function formatExactCurrencyDisplay(paise: bigint): string {
  return formatInrExact(paise).replace('-', '−');
}

export function formatPercentDisplay(value: number | null, showPlus = false): string {
  if (value === null || !Number.isFinite(value)) return 'Unavailable';
  const fixed = Math.abs(value).toFixed(2);
  if (value < 0) return `−${fixed}%`;
  if (value > 0 && showPlus) return `+${fixed}%`;
  return `${fixed}%`;
}

function roundDivHalfAway(numerator: bigint, denominator: bigint): bigint {
  let quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder * 2n >= denominator) {
    quotient += 1n;
  }
  return quotient;
}

function formatIndianDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}`;
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;

export function formatReadableDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const monthName = MONTH_NAMES[monthIdx];
  if (!monthName) return isoDate;
  return `${day} ${monthName} ${year}`;
}

export function formatAxisTick(value: number, scale: ChartScaleMeta): string {
  if (!Number.isFinite(value)) return '';
  if (value === 0) return '0';
  const sign = value < 0 ? '−' : '';
  const abs = Math.abs(value);
  if (scale.scale === 'rupees') {
    if (abs >= 1000) return `${sign}${Math.round(abs / 1000)}k`;
    return `${sign}${Math.round(abs)}`;
  }
  const formatted = Number.isInteger(abs) ? String(abs) : abs.toFixed(abs < 10 ? 1 : 0);
  return `${sign}${formatted}`;
}

export function explainUnavailableComparison(reason: string | null): string {
  switch (reason) {
    case 'first_year_in_coverage':
      return 'First financial year in the supplied records.';
    case 'missing_previous_year':
      return 'Growth comparison unavailable — prior year accounts are not supplied.';
    case 'missing_current_year':
      return 'Growth comparison unavailable — accounts for this year are not supplied.';
    case 'conflict_previous_year':
    case 'conflict_current_year':
      return 'Growth comparison unavailable because accounts conflict for one of the years.';
    case 'invalid_unit_previous_year':
    case 'invalid_unit_current_year':
      return 'Growth comparison unavailable due to an unrecognized monetary unit.';
    case 'invalid_record_previous_year':
    case 'invalid_record_current_year':
      return 'Growth comparison unavailable because a filing was excluded due to invalid data.';
    case 'zero_baseline':
      return 'Growth comparison unavailable — percentage change is undefined from zero.';
    case 'negative_baseline':
      return 'Growth comparison unavailable for a negative revenue baseline.';
    case 'profit_loss_swing':
      return 'Switched between profit and loss — shown as an absolute rupee change.';
    case 'loss_to_loss':
      return 'Both years reported losses — shown as an absolute rupee change.';
    case 'suspicious_current_year':
      return 'Growth comparison unavailable because this year is flagged for review.';
    case 'suspicious_previous_year':
      return 'Growth comparison unavailable because the prior year is flagged for review.';
    default:
      return 'Growth comparison unavailable.';
  }
}

export function explainUnavailableMargin(reason: string | null): string {
  switch (reason) {
    case 'missing_accounts':
      return 'Information unavailable';
    case 'zero_revenue':
      return 'Undefined (zero revenue)';
    case 'negative_revenue':
      return 'Not meaningful (negative revenue)';
    case 'conflict':
      return 'Unavailable (conflicting filings)';
    case 'invalid_unit':
      return 'Unavailable (unrecognized unit)';
    case 'invalid_record':
      return 'Unavailable (excluded filing)';
    default:
      return 'Information unavailable';
  }
}

/**
 * Formats integer paise cleanly for prose headlines (strips ".00" on round lakhs/crores:
 * e.g., 45,00,000 INR -> "₹45 lakh", 29,80,000 INR -> "₹29.80 lakh", 6,38,00,000 INR -> "₹6.38 crore").
 */
export function formatCompactProseInr(paise: bigint): string {
  return formatInrCompact(paise).replace(/\.00 (lakh|crore)$/, ' $1');
}

/* -------------------------------------------------------------------------- */
/* Dynamic concise executive summary (target ~55–80 words, zero hardcoding)   */
/* -------------------------------------------------------------------------- */

export interface ExecutiveSummarySegment {
  text: string;
  strong?: boolean;
}

export interface ExecutiveSummaryParagraphs {
  /** Paragraph 1: business journey and significant historical milestones. */
  journey: string;
  /** Paragraph 2: latest financial position (with selective emphasis) and important limitations. */
  currentAndLimitations: ExecutiveSummarySegment[];
}

export function buildExecutiveSummaryParagraphs(
  report: ProcessedCompanyReport,
): ExecutiveSummaryParagraphs {
  const { source, derived } = report;
  const { coverage, summary, financialYears, dataQuality } = derived;
  const name = source.company ?? 'This company';

  if (source.inputStatus === 'invalid') {
    return {
      journey:
        'The supplied filing data could not be read because its structure is invalid. No financial figures have been estimated.',
      currentAndLimitations: [],
    };
  }
  if (source.inputStatus === 'empty' || coverage.totalYears === 0) {
    return {
      journey: `No filing records are available to summarize ${name}.`,
      currentAndLimitations: [],
    };
  }

  const firstReported = financialYears.find((y) => y.revenue !== null && y.profit !== null);
  const latestReported = summary.latestReportedAccountsYear
    ? financialYears.find((y) => y.financialYear === summary.latestReportedAccountsYear) ?? null
    : null;

  const firstProfitYear = financialYears.find((y) => y.profitDirection === 'profit');
  const firstLossYear = financialYears.find((y) => y.profitDirection === 'loss');
  const returnedToLoss = financialYears.find((y) => y.yoyProfit.transitionType === 'profit_to_loss');
  const allotmentYears = [
    ...new Set(
      report.normalized.activeRecords
        .filter((r) => r.payload.kind === 'share_allotment' && r.timelineFinancialYear)
        .map((r) => r.timelineFinancialYear!),
    ),
  ].sort();

  const milestones: string[] = [];
  if (firstProfitYear && firstLossYear && firstLossYear.startYear < firstProfitYear.startYear) {
    milestones.push(`earned its first reported profit in FY ${firstProfitYear.financialYear}`);
  }
  if (summary.totalShareAllotmentRaised && summary.totalShareAllotmentRaised.paise > 0n) {
    const yearPhrase = allotmentYears.length === 1 ? ` in FY ${allotmentYears[0]}` : '';
    milestones.push(
      `raised ${formatCompactProseInr(summary.totalShareAllotmentRaised.paise)} through share allotment${yearPhrase}`,
    );
  }
  if (returnedToLoss) {
    const hadEarlierLoss = financialYears.some(
      (y) => y.startYear < returnedToLoss.startYear && y.profitDirection === 'loss',
    );
    milestones.push(
      `${hadEarlierLoss ? 'returned to' : 'reported'} a loss in FY ${returnedToLoss.financialYear}`,
    );
  }

  const joinClauses = (items: readonly string[]): string => {
    if (items.length <= 1) return items[0] ?? '';
    if (items.length === 2) return `${items[0]} and ${items[1]}`;
    return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
  };

  let journey = '';
  if (firstReported && firstReported.revenue && firstReported.profit) {
    const startRev = formatCompactProseInr(firstReported.revenue.paise);
    const startNet =
      firstReported.profit.paise < 0n
        ? `a ${formatCompactProseInr(-firstReported.profit.paise)} loss`
        : firstReported.profit.paise === 0n
          ? 'breakeven results'
          : `a ${formatCompactProseInr(firstReported.profit.paise)} profit`;
    const partialNote = firstReported.isPotentiallyPartialYear ? ' (a potentially partial year)' : '';

    if (
      milestones.length > 0 &&
      latestReported &&
      latestReported.financialYear !== firstReported.financialYear
    ) {
      journey = `After starting with ${startRev} in revenue and ${startNet} in FY ${firstReported.financialYear}${partialNote}, ${name} ${joinClauses(milestones)}.`;
    } else {
      journey = `${name} began reported filings with ${startRev} in revenue and ${startNet} in FY ${firstReported.financialYear}${partialNote}.`;
    }
  } else if (milestones.length > 0) {
    journey = `${name} ${joinClauses(milestones)}.`;
  } else {
    journey = `Available filings for ${name} contain no complete accounts figures yet.`;
  }

  const currentAndLimitations: ExecutiveSummarySegment[] = [];

  if (
    latestReported &&
    latestReported.revenue &&
    latestReported.profit &&
    (!firstReported || latestReported.financialYear !== firstReported.financialYear)
  ) {
    const latestRev = formatCompactProseInr(latestReported.revenue.paise);
    const latestProfitAbs = formatCompactProseInr(
      latestReported.profit.paise < 0n
        ? -latestReported.profit.paise
        : latestReported.profit.paise,
    );

    currentAndLimitations.push({
      text: `Its latest reported accounts (FY ${latestReported.financialYear}) show `,
    });
    currentAndLimitations.push({ text: latestRev, strong: true });

    if (latestReported.profit.paise === 0n) {
      currentAndLimitations.push({ text: ' in revenue and breakeven results.' });
    } else if (latestReported.profit.paise < 0n) {
      currentAndLimitations.push({ text: ' in revenue and a ' });
      currentAndLimitations.push({ text: latestProfitAbs, strong: true });
      currentAndLimitations.push({ text: ' loss.' });
    } else {
      currentAndLimitations.push({ text: ' in revenue and a ' });
      currentAndLimitations.push({ text: latestProfitAbs, strong: true });
      currentAndLimitations.push({ text: ' profit.' });
    }
  }

  const checks: string[] = [];
  if (coverage.missingAccountsYears.length > 0) {
    checks.push(
      `missing ${coverage.missingAccountsYears.map((y) => `FY ${y}`).join(', ')} accounts`,
    );
  }
  if (coverage.invalidAccountsYears.length > 0) {
    checks.push(
      `excluded ${coverage.invalidAccountsYears.map((y) => `FY ${y}`).join(', ')} filings`,
    );
  }
  if (coverage.conflictingAccountsYears.length > 0) {
    checks.push(
      `conflicting ${coverage.conflictingAccountsYears.map((y) => `FY ${y}`).join(', ')} filings`,
    );
  }
  if (coverage.suspiciousAccountsYears.length > 0) {
    checks.push(
      `unusual ${coverage.suspiciousAccountsYears.map((y) => `FY ${y}`).join(', ')} figures`,
    );
  }
  if (derived.loanChronologyConflicts.length > 0) {
    checks.push(
      derived.loanChronologyConflicts.length === 1
        ? 'a loan filing date mismatch'
        : `${derived.loanChronologyConflicts.length} loan filing date mismatches`,
    );
  }

  const prefix = currentAndLimitations.length > 0 ? ' ' : '';
  if (checks.length > 0) {
    currentAndLimitations.push({
      text: `${prefix}Before relying on the trend, verify ${joinClauses(checks)}.`,
    });
  } else if (dataQuality.summary.needsReviewCount > 0) {
    currentAndLimitations.push({
      text: `${prefix}${dataQuality.summary.needsReviewCount} filing note${dataQuality.summary.needsReviewCount === 1 ? '' : 's'} require manual verification.`,
    });
  }

  return { journey, currentAndLimitations };
}

export function buildExecutiveSummary(report: ProcessedCompanyReport): string {
  const { journey, currentAndLimitations } = buildExecutiveSummaryParagraphs(report);
  const second = currentAndLimitations.map((s) => s.text).join('').trim();
  return second ? `${journey} ${second}` : journey;
}

/* -------------------------------------------------------------------------- */
/* Concise timeline FY headline generator (100% data-driven, zero hardcoding) */
/* -------------------------------------------------------------------------- */

export function buildYearHeadline(
  fy: FinancialYearMetrics,
  allYears: readonly FinancialYearMetrics[] = [],
): string {
  const hasInc = fy.events.some((e) => e.form.trim().toLowerCase() === 'incorporation');
  const allotmentPaise = fy.events
    .filter((e) => e.form.trim().toLowerCase() === 'share allotment' && e.amount)
    .reduce((sum, e) => sum + (e.amount ? e.amount.paise : 0n), 0n);
  const hasDirectorChange = fy.events.some((e) => {
    const l = e.form.trim().toLowerCase();
    return l === 'director joined' || l === 'director left';
  });
  const hasLoan = fy.events.some((e) => {
    const l = e.form.trim().toLowerCase();
    return l === 'loan registered' || l === 'loan repaid';
  });

  const revText = fy.revenue ? formatCompactProseInr(fy.revenue.paise) : '';
  const profAbsText = fy.profit
    ? formatCompactProseInr(fy.profit.paise < 0n ? -fy.profit.paise : fy.profit.paise)
    : '';

  const earlierYears = allYears.filter((y) => y.startYear < fy.startYear);
  const hadPriorProfit = earlierYears.some((y) => y.profitDirection === 'profit');
  const hadPriorLoss = earlierYears.some((y) => y.profitDirection === 'loss');
  const lastValidPrior = [...earlierYears]
    .reverse()
    .find((y) => y.revenue !== null && !y.hasSuspiciousVariation);

  if (fy.accountsStatus === 'missing') {
    if (hasDirectorChange) return 'Leadership changes; accounts not supplied';
    if (allotmentPaise > 0n) {
      return `${formatCompactProseInr(allotmentPaise)} raised through share allotment; accounts not supplied`;
    }
    if (hasLoan) return 'Loan filings recorded; accounts not supplied';
    return 'Accounts not supplied';
  }
  if (fy.accountsStatus === 'conflict') {
    return 'Conflicting accounts filings need review';
  }
  if (fy.accountsStatus === 'invalid_record' || fy.accountsStatus === 'invalid_unit') {
    return 'Accounts excluded pending data verification';
  }
  if (fy.hasSuspiciousVariation) {
    if (fy.yoyRevenue.absoluteChangePaise !== null && fy.yoyRevenue.absoluteChangePaise < 0n) {
      return `Reported revenue falls to ${revText} — flagged for review`;
    }
    if (fy.yoyRevenue.absoluteChangePaise !== null && fy.yoyRevenue.absoluteChangePaise > 0n) {
      return `Reported revenue jumps to ${revText} — flagged for review`;
    }
    return `Unusual reported figures (${revText}) — flagged for review`;
  }
  if (fy.accountsStatus === 'revised') {
    if (fy.profitDirection === 'profit') {
      return `Revised accounts show a ${profAbsText} profit`;
    }
    if (fy.profitDirection === 'loss') {
      return `Revised accounts show a ${profAbsText} loss`;
    }
    return 'Revised accounts show breakeven results';
  }
  if (hasInc) {
    if (fy.profitDirection === 'loss') {
      return `Company starts with ${revText} revenue and a ${profAbsText} loss`;
    }
    if (fy.profitDirection === 'profit') {
      return `Company starts with ${revText} revenue and a ${profAbsText} profit`;
    }
    return 'Company incorporated and first accounts filed';
  }
  if (fy.yoyProfit.transitionType === 'loss_to_profit') {
    return !hadPriorProfit
      ? 'The company earns its first reported profit'
      : `The company returns to a ${profAbsText} profit`;
  }
  if (fy.yoyProfit.transitionType === 'profit_to_loss') {
    const lossPhrase = hadPriorLoss ? 'returns to a loss' : 'reports a loss';
    if (fy.yoyRevenue.percentChange !== null && fy.yoyRevenue.percentChange < 0) {
      return `Revenue falls ${Math.abs(fy.yoyRevenue.percentChange).toFixed(2)}% as the company ${lossPhrase}`;
    }
    if (fy.yoyRevenue.percentChange !== null && fy.yoyRevenue.percentChange > 0) {
      return `Revenue grows ${fy.yoyRevenue.percentChange.toFixed(2)}%, but the company ${lossPhrase}`;
    }
    return `The company ${lossPhrase} of ${profAbsText}`;
  }
  if (allotmentPaise > 0n) {
    return `${formatCompactProseInr(allotmentPaise)} raised through share allotment`;
  }
  if (
    fy.yoyRevenue.percentChange !== null &&
    !fy.yoyRevenue.isPotentiallyNonComparable
  ) {
    if (fy.yoyRevenue.percentChange > 0) {
      return `Revenue grows ${fy.yoyRevenue.percentChange.toFixed(2)}% to ${revText}`;
    }
    if (fy.yoyRevenue.percentChange < 0) {
      return `Revenue falls ${Math.abs(fy.yoyRevenue.percentChange).toFixed(2)}% to ${revText}`;
    }
    return `Revenue holds steady at ${revText}`;
  }
  if (
    fy.revenue &&
    lastValidPrior?.revenue &&
    fy.revenue.paise > lastValidPrior.revenue.paise
  ) {
    return `Revenue reaches ${revText}`;
  }
  return revText ? `Revenue stands at ${revText}` : 'Financial accounts reported';
}

/* -------------------------------------------------------------------------- */
/* Deterministic active navigation section computation                        */
/* -------------------------------------------------------------------------- */

export interface SectionRectInfo {
  id: string;
  top: number;
}

/**
 * Pure scroll-spy calculation accounting for sticky header height, tall/short sections,
 * scrolling direction, expanded accordions, and bottom-of-page short last sections.
 */
export function computeActiveSectionId(
  sections: readonly SectionRectInfo[],
  activationOffsetPx: number,
  isAtBottom: boolean,
): string {
  if (sections.length === 0) return 'overview';
  if (isAtBottom) {
    return sections[sections.length - 1]!.id;
  }

  let activeId = sections[0]!.id;
  for (const section of sections) {
    if (section.top <= activationOffsetPx) {
      activeId = section.id;
    } else {
      break;
    }
  }
  return activeId;
}

/* -------------------------------------------------------------------------- */
/* Exact revised vs original delta calculation (BigInt paise, zero float)     */
/* -------------------------------------------------------------------------- */

export interface RevisionComparison {
  originalId: string;
  originalFiledDate: string;
  originalRevenuePaise: bigint;
  originalProfitPaise: bigint;
  originalMarginPercent: number | null;
  revisedId: string;
  revisedFiledDate: string;
  revisedRevenuePaise: bigint;
  revisedProfitPaise: bigint;
  revisedMarginPercent: number | null;
  revenueDeltaPaise: bigint;
  revenueDeltaPercent: number | null;
  profitDeltaPaise: bigint;
  profitDeltaPercent: number | null;
  marginDeltaPp: number | null;
}

export function buildRevisionComparison(
  original: NormalizedFilingRecord,
  revised: NormalizedFilingRecord,
): RevisionComparison | null {
  if (original.payload.kind !== 'accounts' || revised.payload.kind !== 'accounts') return null;
  if (
    !original.payload.revenue ||
    !original.payload.profit ||
    !revised.payload.revenue ||
    !revised.payload.profit
  ) {
    return null;
  }

  const origRev = original.payload.revenue.paise;
  const origProf = original.payload.profit.paise;
  const revRev = revised.payload.revenue.paise;
  const revProf = revised.payload.profit.paise;

  const origMargin = origRev > 0n ? computePercentBigInt(origProf, origRev) : null;
  const revMargin = revRev > 0n ? computePercentBigInt(revProf, revRev) : null;
  const marginDeltaPp =
    origMargin !== null && revMargin !== null
      ? Math.round((revMargin - origMargin) * 100) / 100
      : null;

  return {
    originalId: original.id,
    originalFiledDate: original.filedDate,
    originalRevenuePaise: origRev,
    originalProfitPaise: origProf,
    originalMarginPercent: origMargin,
    revisedId: revised.id,
    revisedFiledDate: revised.filedDate,
    revisedRevenuePaise: revRev,
    revisedProfitPaise: revProf,
    revisedMarginPercent: revMargin,
    revenueDeltaPaise: revRev - origRev,
    revenueDeltaPercent: origRev > 0n ? computePercentBigInt(revRev - origRev, origRev) : null,
    profitDeltaPaise: revProf - origProf,
    profitDeltaPercent:
      origProf > 0n && revProf > 0n ? computePercentBigInt(revProf - origProf, origProf) : null,
    marginDeltaPp,
  };
}

/* -------------------------------------------------------------------------- */
/* Unified explorer row model (keeps active, superseded, conflict & excluded) */
/* -------------------------------------------------------------------------- */

export interface FilingExplorerRow {
  rowKey: string;
  filingId: string;
  form: string;
  filedDisplay: string;
  sortDate: string;
  financialYear: string | null;
  financialYearSource: 'explicit_field' | 'derived_from_filing_date' | 'unavailable';
  originalSummary: string;
  originalUnit: string | null;
  statusLabel: string;
  statusTone: 'active' | 'superseded' | 'warning' | 'excluded';
  filterBucket: 'active' | 'superseded' | 'duplicate' | 'conflict' | 'excluded';
  mergedDuplicateCount: number;
  normalizedRecord: NormalizedFilingRecord | null;
  quarantinedRecord: QuarantinedRecord | null;
}

export function buildExplorerRows(report: ProcessedCompanyReport): FilingExplorerRow[] {
  const rows: FilingExplorerRow[] = [];

  for (const rec of report.normalized.records) {
    let originalSummary = '—';
    let originalUnit: string | null = null;

    switch (rec.payload.kind) {
      case 'accounts':
        originalUnit = rec.originalValues.unit ?? rec.payload.rawUnit;
        originalSummary = `Rev ${rec.originalValues.revenue ?? '—'}, Profit ${rec.originalValues.profit ?? '—'}`;
        break;
      case 'annual_return':
        originalSummary = `${rec.originalValues.shareholders ?? rec.payload.shareholders} shareholders`;
        break;
      case 'incorporation':
        originalUnit = 'INR';
        originalSummary = `Capital ${rec.payload.capital ? formatInrExact(rec.payload.capital.paise) : '—'}, ${rec.payload.directors.length} directors`;
        break;
      case 'share_allotment':
        originalUnit = 'INR';
        originalSummary = `${rec.payload.shares.toLocaleString('en-IN')} shares, raised ${rec.payload.raised ? formatInrCompact(rec.payload.raised.paise) : '—'}`;
        break;
      case 'loan_registered':
      case 'loan_repaid':
        originalUnit = 'INR';
        originalSummary = `${rec.payload.lender}, ${rec.payload.amount ? formatInrCompact(rec.payload.amount.paise) : '—'}`;
        break;
      case 'director_joined':
      case 'director_left':
        originalSummary = rec.payload.name;
        break;
      case 'other':
        originalSummary = 'Custom fields preserved';
        break;
    }

    const isDuplicate = rec.sourceIndices.length > 1;
    let statusTone: FilingExplorerRow['statusTone'] = 'active';
    let statusLabel = getReconciliationStatusLabel(rec.reconciliationStatus);
    let filterBucket: FilingExplorerRow['filterBucket'] = 'active';

    if (rec.reconciliationStatus === 'superseded') {
      statusTone = 'superseded';
      filterBucket = 'superseded';
    } else if (rec.reconciliationStatus === 'conflict') {
      statusTone = 'warning';
      filterBucket = 'conflict';
    } else if (rec.reconciliationStatus === 'quarantined') {
      statusTone = 'excluded';
      filterBucket = 'excluded';
    } else if (rec.payload.kind === 'accounts' && !rec.payload.unitValid) {
      statusTone = 'warning';
      statusLabel = 'Unrecognized unit';
      filterBucket = 'excluded';
    } else if (isDuplicate) {
      statusLabel = `Active (${rec.sourceIndices.length} merged)`;
      filterBucket = 'duplicate';
    }

    rows.push({
      rowKey: rec.recordKey,
      filingId: rec.id,
      form: rec.form,
      filedDisplay: formatReadableDate(rec.filedDate),
      sortDate: rec.filedDate,
      financialYear: rec.timelineFinancialYear,
      financialYearSource: rec.financialYearSource,
      originalSummary,
      originalUnit,
      statusLabel,
      statusTone,
      filterBucket,
      mergedDuplicateCount: rec.sourceIndices.length > 1 ? rec.sourceIndices.length : 0,
      normalizedRecord: rec,
      quarantinedRecord: null,
    });
  }

  for (const q of report.normalized.quarantinedRecords) {
    const orig = q.originalValues;
    let summary = 'Invalid record preserved';
    if (orig?.revenue !== undefined || orig?.profit !== undefined) {
      summary = `Rev ${orig.revenue ?? '—'}, Profit ${orig.profit ?? '—'}`;
    } else if (orig?.shareholders !== undefined) {
      summary = `${orig.shareholders} shareholders`;
    }

    rows.push({
      rowKey: `quar-${q.sourceIndex}`,
      filingId: q.filingId ?? `Row ${q.sourceIndex + 1}`,
      form: q.form ?? 'Unreadable form',
      filedDisplay: typeof orig?.filed === 'string' ? orig.filed : 'Missing/invalid date',
      sortDate: '9999-99-99',
      financialYear: q.financialYear,
      financialYearSource: q.financialYear ? 'explicit_field' : 'unavailable',
      originalSummary: summary,
      originalUnit: orig?.unit ?? null,
      statusLabel: `Excluded (${getCategoryLabel(q.issueCategory)})`,
      statusTone: 'excluded',
      filterBucket: 'excluded',
      mergedDuplicateCount: 0,
      normalizedRecord: null,
      quarantinedRecord: q,
    });
  }

  // Strictly sort by normalized filing date ascending, then form name, then ID
  rows.sort((a, b) => {
    if (a.sortDate !== b.sortDate) return a.sortDate.localeCompare(b.sortDate);
    const formCmp = a.form.localeCompare(b.form);
    if (formCmp !== 0) return formCmp;
    return a.filingId.localeCompare(b.filingId);
  });

  return rows;
}

export function findFindingsForFiling(
  findings: readonly DataQualityFinding[],
  filingId: string | null,
  sourceIndices: readonly number[],
): DataQualityFinding[] {
  return findings.filter((f) => {
    if (filingId && f.relatedFilingIds.includes(filingId)) return true;
    return sourceIndices.some((idx) => f.relatedSourceIndices.includes(idx));
  });
}

/**
 * Formats a short, honest count of shareholders snapshot change only when comparing two present returns.
 */
export function getPriorAnnualReturn(
  financialYears: readonly FinancialYearMetrics[],
  currentFy: string,
): { financialYear: string; shareholders: number } | null {
  let last: { financialYear: string; shareholders: number } | null = null;
  for (const fy of financialYears) {
    if (fy.financialYear === currentFy) return last;
    if (fy.annualReturnStatus === 'present' && fy.shareholders !== null) {
      last = { financialYear: fy.financialYear, shareholders: fy.shareholders };
    }
  }
  return null;
}

/**
 * Clean helper to locate the incorporation filing record for Overview display.
 */
export function getIncorporationRecord(
  report: ProcessedCompanyReport,
): NormalizedFilingRecord | null {
  const candidates = report.normalized.activeRecords.filter(
    (r) => r.payload.kind === 'incorporation',
  );
  candidates.sort((a, b) => a.filedDate.localeCompare(b.filedDate));
  return candidates[0] ?? null;
}

/**
 * Clean helper to safely format raw JSON for audit inspection without throwing on BigInt.
 */
export function safeJsonStringify(value: unknown): string {
  try {
    return JSON.stringify(
      value,
      (_key, v: unknown) => (typeof v === 'bigint' ? v.toString() : v),
      2,
    );
  } catch {
    return 'Unable to display raw record.';
  }
}
