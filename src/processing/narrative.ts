import { formatInrCompact } from './money';
import type {
  BusinessNarrative,
  CoverageSummary,
  DataQualityReport,
  DerivedSummaryMetrics,
  FinancialYearMetrics,
  LoanChronologyCheck,
  NarrativeObservation,
  SourceDataset,
  TimelineEntry,
} from '../types/filings';

/**
 * Generates concise, deterministic, plain-English observations derived strictly
 * from processed records — no external AI APIs, no hardcoded dataset specifics,
 * and no unsupported causal, regulatory, or solvency claims.
 */
export function buildBusinessNarrative(
  source: SourceDataset,
  coverage: CoverageSummary,
  summary: DerivedSummaryMetrics,
  financialYears: readonly FinancialYearMetrics[],
  timeline: readonly TimelineEntry[],
  loanChronologyConflicts: readonly LoanChronologyCheck[],
  dataQuality: DataQualityReport,
): BusinessNarrative {
  const companyLabel = source.company ?? 'This company';

  if (source.inputStatus === 'invalid') {
    const overview =
      'The supplied dataset could not be processed because its top-level structure is invalid.';
    return {
      overview,
      observations: [
        {
          id: 'NAR-001',
          category: 'data_quality',
          financialYear: null,
          text: overview,
          sourceFilingIds: [],
          relatedIssueIds: dataQuality.findings.map((f) => f.id),
        },
      ],
    };
  }

  if (source.inputStatus === 'empty' || coverage.totalYears === 0) {
    const overview = `No valid filing records were available to build a financial timeline for ${companyLabel}.`;
    return {
      overview,
      observations: [
        {
          id: 'NAR-001',
          category: 'gap_or_unavailable',
          financialYear: null,
          text: overview,
          sourceFilingIds: [],
          relatedIssueIds: dataQuality.findings.map((f) => f.id),
        },
      ],
    };
  }

  const observations: NarrativeObservation[] = [];
  let seq = 1;
  const nextId = () => `NAR-${String(seq++).padStart(3, '0')}`;

  // 1. Overview paragraph
  const spanText =
    coverage.startFinancialYear === coverage.endFinancialYear
      ? `FY ${coverage.startFinancialYear}`
      : `FY ${coverage.startFinancialYear} to FY ${coverage.endFinancialYear}`;

  const latestText =
    summary.latestReportedAccountsYear &&
    summary.latestReportedRevenue &&
    summary.latestReportedProfit
      ? ` In the latest reported accounts (FY ${summary.latestReportedAccountsYear}, ${summary.latestReportedFilingId}), revenue was ${formatInrCompact(summary.latestReportedRevenue.paise)} with a ${
          summary.latestReportedProfit.paise < 0n
            ? `loss of ${formatInrCompact(-summary.latestReportedProfit.paise)}`
            : `profit of ${formatInrCompact(summary.latestReportedProfit.paise)}`
        }.`
      : '';

  const reviewNote =
    dataQuality.summary.needsReviewCount > 0
      ? ` ${dataQuality.summary.needsReviewCount} data-quality finding${dataQuality.summary.needsReviewCount === 1 ? '' : 's'} require manual review.`
      : '';

  const overview = `${companyLabel} has filings spanning ${spanText} (${coverage.totalYears} financial year${coverage.totalYears === 1 ? '' : 's'}), with Accounts reported for ${coverage.reportedAccountsYears.length} year${coverage.reportedAccountsYears.length === 1 ? '' : 's'}.${latestText}${reviewNote}`;

  observations.push({
    id: nextId(),
    category: 'overview',
    financialYear: null,
    text: overview,
    sourceFilingIds: summary.latestReportedFilingId ? [summary.latestReportedFilingId] : [],
    relatedIssueIds: [],
  });

  // 2. Year-by-year financial observations
  for (const fy of financialYears) {
    if (fy.accountsStatus === 'missing') {
      observations.push({
        id: nextId(),
        category: 'gap_or_unavailable',
        financialYear: fy.financialYear,
        text: `FY ${fy.financialYear}: No Accounts filing is present in this dataset, so revenue and profit are unavailable (not assumed to be zero).`,
        sourceFilingIds: fy.sourceFilingIds,
        relatedIssueIds: fy.warningIssueIds,
      });
      continue;
    }

    if (fy.accountsStatus === 'conflict') {
      observations.push({
        id: nextId(),
        category: 'data_quality',
        financialYear: fy.financialYear,
        text: `FY ${fy.financialYear}: Financial figures are withheld because conflicting Accounts filings require manual review.`,
        sourceFilingIds: fy.conflictingAccountsFilingIds.length > 0 ? fy.conflictingAccountsFilingIds : fy.sourceFilingIds,
        relatedIssueIds: fy.warningIssueIds,
      });
      continue;
    }

    if (fy.accountsStatus === 'invalid_unit') {
      observations.push({
        id: nextId(),
        category: 'data_quality',
        financialYear: fy.financialYear,
        text: `FY ${fy.financialYear}: Accounts filing ${fy.activeAccountsFilingId ?? ''} uses an unrecognized monetary unit, so normalized INR figures are withheld pending verification.`,
        sourceFilingIds: fy.activeAccountsFilingId ? [fy.activeAccountsFilingId] : [],
        relatedIssueIds: fy.warningIssueIds,
      });
      continue;
    }

    if (fy.accountsStatus === 'invalid_record') {
      const ids = fy.traceability.excludedAccountsFilingIds;
      observations.push({
        id: nextId(),
        category: 'data_quality',
        financialYear: fy.financialYear,
        text: `FY ${fy.financialYear}: Accounts filing${ids.length === 1 ? '' : 's'}${ids.length > 0 ? ` (${ids.join(', ')})` : ''} exist for this year but were excluded from calculations due to invalid data (such as an invalid filing date). Original reported values are preserved for inspection; this year is not missing.`,
        sourceFilingIds: ids,
        relatedIssueIds: fy.warningIssueIds,
      });
      continue;
    }

    if (!fy.revenue || !fy.profit) continue;

    const profitLabel =
      fy.profit.paise < 0n
        ? `a loss of ${formatInrCompact(-fy.profit.paise)}`
        : fy.profit.paise === 0n
          ? 'breakeven (₹0)'
          : `a profit of ${formatInrCompact(fy.profit.paise)}`;

    const revisedClause =
      fy.accountsStatus === 'revised'
        ? ` (using revised filing ${fy.activeAccountsFilingId}${
            fy.supersededAccountsFilingIds.length > 0
              ? `, superseding ${fy.supersededAccountsFilingIds.join(', ')}`
              : ''
          })`
        : ` (${fy.activeAccountsFilingId})`;

    const sentences: string[] = [
      `FY ${fy.financialYear}${revisedClause}: Reported revenue was ${formatInrCompact(fy.revenue.paise)} and reported result was ${profitLabel}.`,
    ];

    if (fy.isPotentiallyPartialYear && fy.partialYearFilingIds.length > 0) {
      sentences.push(
        `Incorporation filing (${fy.partialYearFilingIds.join(', ')}) falls after ${fy.startYear}-04-01, so this may represent a partial reporting period (the filing date does not confirm when commercial operations commenced).`,
      );
    }

    if (fy.hasSuspiciousVariation) {
      sentences.push(
        `This year is flagged for a review-worthy unusual variation (not a confirmed data error); values are shown as originally reported and affected growth comparisons are unavailable.`,
      );
    } else if (fy.yoyRevenue.previousFinancialYear) {
      if (fy.yoyRevenue.description) {
        sentences.push(fy.yoyRevenue.description);
      }

      if (
        fy.yoyProfit.transitionType === 'loss_to_profit' ||
        fy.yoyProfit.transitionType === 'profit_to_loss'
      ) {
        if (fy.yoyProfit.description) sentences.push(fy.yoyProfit.description);
      } else if (fy.yoyProfit.percentChange !== null && fy.yoyProfit.description) {
        sentences.push(fy.yoyProfit.description);
      } else if (
        fy.yoyProfit.percentUnavailableReason === 'loss_to_loss' &&
        fy.yoyProfit.description
      ) {
        sentences.push(fy.yoyProfit.description);
      }
    }

    const isSwing =
      fy.yoyProfit.transitionType === 'loss_to_profit' ||
      fy.yoyProfit.transitionType === 'profit_to_loss';

    observations.push({
      id: nextId(),
      category: isSwing ? 'profit_loss_shift' : 'revenue_profit',
      financialYear: fy.financialYear,
      text: sentences.join(' '),
      sourceFilingIds: [
        ...(fy.activeAccountsFilingId ? [fy.activeAccountsFilingId] : []),
        ...fy.supersededAccountsFilingIds,
      ].sort(),
      relatedIssueIds: fy.warningIssueIds,
    });
  }

  // 3. Key corporate event observations (based strictly on filing dates)
  const shareAllotmentEntries = timeline.filter(
    (entry) => entry.form.trim().toLowerCase() === 'share allotment' && entry.reconciliationStatus === 'active',
  );
  if (shareAllotmentEntries.length > 0 && summary.totalShareAllotmentRaised) {
    observations.push({
      id: nextId(),
      category: 'corporate_event',
      financialYear: shareAllotmentEntries.length === 1 ? (shareAllotmentEntries[0]?.timelineFinancialYear ?? null) : null,
      text: `Share allotment filings (${summary.shareAllotmentFilingIds.join(', ')}) record ${formatInrCompact(summary.totalShareAllotmentRaised.paise)} raised across ${shareAllotmentEntries.length} allotment filing${shareAllotmentEntries.length === 1 ? '' : 's'}.`,
      sourceFilingIds: summary.shareAllotmentFilingIds,
      relatedIssueIds: [],
    });
  }

  const directorEntries = timeline.filter((entry) => {
    const lower = entry.form.trim().toLowerCase();
    return (
      (lower === 'director joined' || lower === 'director left') &&
      entry.reconciliationStatus === 'active'
    );
  });
  if (directorEntries.length > 0) {
    observations.push({
      id: nextId(),
      category: 'corporate_event',
      financialYear: null,
      text: `Recorded ${directorEntries.length} director change filing${directorEntries.length === 1 ? '' : 's'} (${directorEntries.map((d) => `${d.filingId} filed ${d.filedDate}`).join(', ')}).`,
      sourceFilingIds: directorEntries.map((d) => d.filingId).sort(),
      relatedIssueIds: [],
    });
  }

  // 4. Loan chronology conflict caveats (strictly neutral, no debt/identity assumption)
  for (const conflict of loanChronologyConflicts) {
    const relatedIds = dataQuality.findings
      .filter(
        (f) =>
          f.category === 'loan_chronology_conflict' &&
          f.relatedFilingIds.includes(conflict.repaidFilingId) &&
          f.relatedFilingIds.includes(conflict.registeredFilingId),
      )
      .map((f) => f.id);

    observations.push({
      id: nextId(),
      category: 'data_quality',
      financialYear: null,
      text: `Potential loan chronology conflict: "${conflict.repaidFilingId}" (Loan repaid, filed ${conflict.repaidFiledDate}) precedes "${conflict.registeredFilingId}" (Loan registered, filed ${conflict.registeredFiledDate}) for lender "${conflict.lender}" and amount ${formatInrCompact(conflict.amount.paise)}. No loan identifier is present, so it cannot be confirmed whether both filings cover the same loan.`,
      sourceFilingIds: conflict.sourceFilingIds,
      relatedIssueIds: relatedIds,
    });
  }

  // 5. Incomplete annual return coverage caveat (no compliance assertion)
  if (coverage.missingAnnualReturnYears.length > 0) {
    const arIssueIds = dataQuality.findings
      .filter((f) => f.category === 'incomplete_annual_return_coverage')
      .map((f) => f.id);

    const shareholderContext =
      summary.latestShareholdersCount !== null && summary.latestShareholdersYear
        ? ` The latest available shareholder count is ${summary.latestShareholdersCount} (FY ${summary.latestShareholdersYear}, ${summary.latestShareholdersFilingId}).`
        : '';

    observations.push({
      id: nextId(),
      category: 'gap_or_unavailable',
      financialYear: null,
      text: `Annual return filings are available for ${coverage.annualReturnYears.length} of ${coverage.totalYears} financial years in coverage (missing from this dataset: ${coverage.missingAnnualReturnYears.join(', ')}). This extract alone does not establish regulatory non-filing or non-compliance.${shareholderContext}`,
      sourceFilingIds: summary.latestShareholdersFilingId ? [summary.latestShareholdersFilingId] : [],
      relatedIssueIds: arIssueIds,
    });
  }

  // 6. Methodology caveat regarding filing dates vs legal effective dates
  observations.push({
    id: nextId(),
    category: 'methodology_note',
    financialYear: null,
    text: 'All event dates reflect filing dates supplied in the dataset and should not be read as confirmed legal effective dates. Financial observations describe reported records only and do not imply reasons for performance changes, outstanding debt, default, or insolvency.',
    sourceFilingIds: [],
    relatedIssueIds: [],
  });

  return {
    overview,
    observations,
  };
}
