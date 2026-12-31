import { AlertTriangle, FileSearch, Info, TrendingDown, TrendingUp } from 'lucide-react';
import type { ProcessedCompanyReport } from '../types/filings';
import {
  explainUnavailableComparison,
  explainUnavailableMargin,
  formatCurrencyShort,
  formatExactCurrencyDisplay,
  formatPercentDisplay,
} from '../utils/presentation';
import { NoWrapFyText } from './NoWrapFyText';

interface FinancialHighlightsProps {
  report: ProcessedCompanyReport;
  onInspectFiling: (filingId: string) => void;
}

export function FinancialHighlights({ report, onInspectFiling }: FinancialHighlightsProps) {
  const { coverage, summary, financialYears } = report.derived;
  const latestFy = summary.latestReportedAccountsYear
    ? financialYears.find((y) => y.financialYear === summary.latestReportedAccountsYear) ?? null
    : null;

  const showShareholdersCard =
    summary.latestShareholdersCount !== null && summary.latestShareholdersYear !== null;
  const showAllotmentCard =
    !showShareholdersCard && summary.totalShareAllotmentRaised !== null;

  const hasFourthCard = showShareholdersCard || showAllotmentCard;

  const isLatestBehindCoverage =
    latestFy !== null &&
    coverage.endFinancialYear !== null &&
    latestFy.financialYear !== coverage.endFinancialYear;

  const isProfitSwing =
    latestFy !== null &&
    (latestFy.yoyProfit.transitionType === 'loss_to_profit' ||
      latestFy.yoyProfit.transitionType === 'profit_to_loss');

  const sharedUnavailableComparisonReason =
    latestFy !== null &&
    latestFy.yoyRevenue.percentChange === null &&
    latestFy.yoyProfit.percentChange === null &&
    !isProfitSwing &&
    latestFy.yoyRevenue.percentUnavailableReason !== null &&
    latestFy.yoyRevenue.percentUnavailableReason ===
      latestFy.yoyProfit.percentUnavailableReason
      ? latestFy.yoyRevenue.percentUnavailableReason
      : null;

  return (
    <section
      aria-labelledby="highlights-heading"
      className="pb-10"
    >
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2
          id="highlights-heading"
          className="font-serif text-xl font-semibold text-[#182C44] sm:text-2xl"
        >
          Financial Highlights
        </h2>
        {latestFy && (
          <p className="text-xs text-[#606B79]">
            Figures from latest reported accounts (
            <span className="whitespace-nowrap">FY {latestFy.financialYear}</span>)
            {isLatestBehindCoverage ? (
              <>
                {' '}
                — coverage extends to{' '}
                <span className="whitespace-nowrap">FY {coverage.endFinancialYear}</span>
              </>
            ) : (
              ''
            )}
          </p>
        )}
      </div>

      {!latestFy ? (
        <div className="rounded-xl border border-[#E5E2DB] bg-white p-6 text-sm text-[#606B79]">
          No valid financial accounts are available in this dataset to display summary metrics.
        </div>
      ) : (
        <div className="space-y-3">
          <div
            className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${
              hasFourthCard ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
            }`}
          >
            {/* Card 1: Revenue */}
            <article className="flex flex-col justify-between rounded-xl border border-[#E5E2DB] bg-white p-5">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                    Latest Revenue
                  </p>
                  <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#606B79] tabular-nums">
                    FY {latestFy.financialYear}
                  </span>
                </div>

                <p className="whitespace-nowrap text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[#182C44] tabular-nums">
                  {latestFy.revenue ? formatCurrencyShort(latestFy.revenue.paise) : 'Unavailable'}
                </p>

                {latestFy.revenue && (
                  <p className="text-xs text-[#606B79] tabular-nums">
                    Exact: {formatExactCurrencyDisplay(latestFy.revenue.paise)}
                  </p>
                )}

                {latestFy.hasSuspiciousVariation ? (
                  <div className="pt-1 text-xs leading-relaxed text-[#96600E]">
                    <span className="inline-flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Flagged for review — figure shown as originally reported.</span>
                    </span>
                  </div>
                ) : !sharedUnavailableComparisonReason ? (
                  <div className="pt-1 text-xs leading-relaxed text-[#606B79]">
                    {latestFy.yoyRevenue.percentChange !== null ? (
                      <span className="inline-flex items-center gap-1">
                        {latestFy.yoyRevenue.percentChange >= 0 ? (
                          <TrendingUp className="h-3.5 w-3.5 shrink-0 text-[#237458]" aria-hidden="true" />
                        ) : (
                          <TrendingDown className="h-3.5 w-3.5 shrink-0 text-[#AD4046]" aria-hidden="true" />
                        )}
                        <span className="tabular-nums">
                          {formatPercentDisplay(latestFy.yoyRevenue.percentChange, true)} vs{' '}
                          <span className="whitespace-nowrap">
                            FY {latestFy.yoyRevenue.previousFinancialYear}
                          </span>
                          {latestFy.yoyRevenue.isPotentiallyNonComparable
                            ? ' (potentially non-comparable)'
                            : ''}
                        </span>
                      </span>
                    ) : (
                      <span>
                        <NoWrapFyText
                          text={explainUnavailableComparison(
                            latestFy.yoyRevenue.percentUnavailableReason,
                          )}
                        />
                      </span>
                    )}
                  </div>
                ) : null}
              </div>

              {latestFy.traceability.selectedAccountsFilingId && (
                <div className="mt-4 border-t border-[#E5E2DB] pt-3">
                  <button
                    type="button"
                    onClick={() => onInspectFiling(latestFy.traceability.selectedAccountsFilingId!)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#182C44] hover:text-[#966533]"
                  >
                    <FileSearch className="h-3.5 w-3.5 text-[#966533]" aria-hidden="true" />
                    <span>
                      Source: {latestFy.traceability.selectedAccountsFilingId}
                      {latestFy.accountsStatus === 'revised' ? ' (revised)' : ''}
                    </span>
                  </button>
                </div>
              )}
            </article>

            {/* Card 2: Profit or Loss */}
            <article className="flex flex-col justify-between rounded-xl border border-[#E5E2DB] bg-white p-5">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                    {latestFy.profitDirection === 'loss'
                      ? 'Latest Loss'
                      : latestFy.profitDirection === 'profit'
                        ? 'Latest Profit'
                        : 'Latest Reported Result'}
                  </p>
                  <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#606B79] tabular-nums">
                    FY {latestFy.financialYear}
                  </span>
                </div>

                <p
                  className={`whitespace-nowrap text-[28px] leading-tight font-semibold tracking-[-0.02em] tabular-nums ${
                    latestFy.profitDirection === 'loss'
                      ? 'text-[#AD4046]'
                      : latestFy.profitDirection === 'profit'
                        ? 'text-[#237458]'
                        : 'text-[#182C44]'
                  }`}
                >
                  {latestFy.profit ? formatCurrencyShort(latestFy.profit.paise) : 'Unavailable'}
                </p>

                {latestFy.profit && (
                  <p className="text-xs text-[#606B79] tabular-nums">
                    Exact: {formatExactCurrencyDisplay(latestFy.profit.paise)}
                  </p>
                )}

                {!sharedUnavailableComparisonReason && (
                  <div className="pt-1 text-xs leading-relaxed text-[#606B79]">
                    {latestFy.yoyProfit.percentChange !== null ? (
                      <span className="tabular-nums">
                        {formatPercentDisplay(latestFy.yoyProfit.percentChange, true)} vs{' '}
                        <span className="whitespace-nowrap">
                          FY {latestFy.yoyProfit.previousFinancialYear}
                        </span>
                        {latestFy.yoyProfit.isPotentiallyNonComparable
                          ? ' (potentially non-comparable)'
                          : ''}
                      </span>
                    ) : isProfitSwing && latestFy.yoyProfit.description ? (
                      <span>
                        <NoWrapFyText text={latestFy.yoyProfit.description} />
                      </span>
                    ) : (
                      <span>
                        <NoWrapFyText
                          text={explainUnavailableComparison(
                            latestFy.yoyProfit.percentUnavailableReason,
                          )}
                        />
                      </span>
                    )}
                  </div>
                )}
              </div>

              {latestFy.traceability.selectedAccountsFilingId && (
                <div className="mt-4 border-t border-[#E5E2DB] pt-3">
                  <button
                    type="button"
                    onClick={() => onInspectFiling(latestFy.traceability.selectedAccountsFilingId!)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#182C44] hover:text-[#966533]"
                  >
                    <FileSearch className="h-3.5 w-3.5 text-[#966533]" aria-hidden="true" />
                    <span>Source: {latestFy.traceability.selectedAccountsFilingId}</span>
                  </button>
                </div>
              )}
            </article>

            {/* Card 3: Profit Margin */}
            <article className="flex flex-col justify-between rounded-xl border border-[#E5E2DB] bg-white p-5">
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                    Profit Margin
                  </p>
                  <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#606B79] tabular-nums">
                    FY {latestFy.financialYear}
                  </span>
                </div>

                <p
                  className={`whitespace-nowrap text-[28px] leading-tight font-semibold tracking-[-0.02em] tabular-nums ${
                    latestFy.profitMarginPercent !== null && latestFy.profitMarginPercent < 0
                      ? 'text-[#AD4046]'
                      : 'text-[#182C44]'
                  }`}
                >
                  {latestFy.profitMarginPercent !== null
                    ? formatPercentDisplay(latestFy.profitMarginPercent)
                    : 'Unavailable'}
                </p>

                <p className="text-xs leading-relaxed text-[#606B79]">
                  {latestFy.profitMarginPercent !== null
                    ? latestFy.hasSuspiciousVariation
                      ? 'Calculated from reported figures flagged for review.'
                      : 'Reported profit as a percentage of revenue.'
                    : explainUnavailableMargin(latestFy.profitMarginUnavailableReason)}
                </p>
              </div>

              {latestFy.traceability.selectedAccountsFilingId && (
                <div className="mt-4 border-t border-[#E5E2DB] pt-3">
                  <button
                    type="button"
                    onClick={() => onInspectFiling(latestFy.traceability.selectedAccountsFilingId!)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#182C44] hover:text-[#966533]"
                  >
                    <FileSearch className="h-3.5 w-3.5 text-[#966533]" aria-hidden="true" />
                    <span>Source: {latestFy.traceability.selectedAccountsFilingId}</span>
                  </button>
                </div>
              )}
            </article>

            {/* Optional Card 4: Shareholders or Capital Raised */}
            {showShareholdersCard && (
              <article className="flex flex-col justify-between rounded-xl border border-[#E5E2DB] bg-white p-5">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                      Shareholders
                    </p>
                    <span className="shrink-0 whitespace-nowrap text-xs font-medium text-[#606B79] tabular-nums">
                      FY {summary.latestShareholdersYear}
                    </span>
                  </div>

                  <p className="whitespace-nowrap text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[#182C44] tabular-nums">
                    {summary.latestShareholdersCount}
                  </p>

                  <p className="text-xs leading-relaxed text-[#606B79]">
                    {summary.latestShareholdersYear !== latestFy.financialYear ? (
                      <>
                        Latest annual return on file (
                        <span className="whitespace-nowrap">
                          FY {summary.latestShareholdersYear}
                        </span>
                        ). Later years are not supplied in this extract.
                      </>
                    ) : (
                      <>
                        Reported in the{' '}
                        <span className="whitespace-nowrap">
                          FY {summary.latestShareholdersYear}
                        </span>{' '}
                        annual return.
                      </>
                    )}
                  </p>
                </div>

                {summary.latestShareholdersFilingId && (
                  <div className="mt-4 border-t border-[#E5E2DB] pt-3">
                    <button
                      type="button"
                      onClick={() => onInspectFiling(summary.latestShareholdersFilingId!)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#182C44] hover:text-[#966533]"
                    >
                      <FileSearch className="h-3.5 w-3.5 text-[#966533]" aria-hidden="true" />
                      <span>Source: {summary.latestShareholdersFilingId}</span>
                    </button>
                  </div>
                )}
              </article>
            )}

            {showAllotmentCard && summary.totalShareAllotmentRaised && (
              <article className="flex flex-col justify-between rounded-xl border border-[#E5E2DB] bg-white p-5">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                      Capital Allotted
                    </p>
                    <span className="shrink-0 text-xs font-medium text-[#606B79]">
                      {summary.shareAllotmentFilingIds.length}{' '}
                      {summary.shareAllotmentFilingIds.length === 1 ? 'filing' : 'filings'}
                    </span>
                  </div>

                  <p className="whitespace-nowrap text-[28px] leading-tight font-semibold tracking-[-0.02em] text-[#182C44] tabular-nums">
                    {formatCurrencyShort(summary.totalShareAllotmentRaised.paise)}
                  </p>

                  <p className="text-xs text-[#606B79] tabular-nums">
                    Exact: {formatExactCurrencyDisplay(summary.totalShareAllotmentRaised.paise)}
                  </p>
                </div>

                {summary.shareAllotmentFilingIds[0] && (
                  <div className="mt-4 border-t border-[#E5E2DB] pt-3">
                    <button
                      type="button"
                      onClick={() => onInspectFiling(summary.shareAllotmentFilingIds[0]!)}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-[#182C44] hover:text-[#966533]"
                    >
                      <FileSearch className="h-3.5 w-3.5 text-[#966533]" aria-hidden="true" />
                      <span>Source: {summary.shareAllotmentFilingIds.join(', ')}</span>
                    </button>
                  </div>
                )}
              </article>
            )}
          </div>

          {sharedUnavailableComparisonReason && (
            <p className="flex items-start gap-2 rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] px-3.5 py-2.5 text-xs leading-relaxed text-[#606B79]">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#966533]" aria-hidden="true" />
              <span>
                <strong className="font-medium text-[#182C44]">
                  Revenue and profit comparison (<span className="whitespace-nowrap">FY {latestFy.financialYear}</span>):
                </strong>{' '}
                <NoWrapFyText text={explainUnavailableComparison(sharedUnavailableComparisonReason)} />
              </span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
