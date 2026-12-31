import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  Building2,
  ChevronDown,
  ChevronUp,
  Coins,
  FileCheck2,
  FileText,
  Landmark,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import type { FinancialYearMetrics, ProcessedCompanyReport, TimelineEntry } from '../types/filings';
import {
  buildYearHeadline,
  explainUnavailableComparison,
  formatCurrencyShort,
  formatExactCurrencyDisplay,
  formatPercentDisplay,
  formatReadableDate,
  getAccountsStatusLabel,
  getPriorAnnualReturn,
} from '../utils/presentation';

import { NoWrapFyText } from './NoWrapFyText';

interface CompanyJourneyProps {
  report: ProcessedCompanyReport;
  onInspectFiling: (filingId: string) => void;
}

interface DisplayEventGroup {
  key: string;
  filedDate: string;
  isSameDayDirectorGroup: boolean;
  entries: TimelineEntry[];
}

function groupCorporateEvents(events: readonly TimelineEntry[]): DisplayEventGroup[] {
  const corporate = events.filter((e) => {
    const lower = e.form.trim().toLowerCase();
    return lower !== 'accounts' && lower !== 'annual return';
  });

  // Group same-day director changes so the UI does not imply unconfirmed intra-day sequence
  const directorByDate = new Map<string, TimelineEntry[]>();
  const otherEvents: TimelineEntry[] = [];

  for (const entry of corporate) {
    const lower = entry.form.trim().toLowerCase();
    if (lower === 'director joined' || lower === 'director left') {
      const list = directorByDate.get(entry.filedDate);
      if (list) list.push(entry);
      else directorByDate.set(entry.filedDate, [entry]);
    } else {
      otherEvents.push(entry);
    }
  }

  const groups: DisplayEventGroup[] = [];
  for (const entry of otherEvents) {
    groups.push({
      key: entry.entryId,
      filedDate: entry.filedDate,
      isSameDayDirectorGroup: false,
      entries: [entry],
    });
  }

  for (const [date, entries] of directorByDate.entries()) {
    groups.push({
      key: `dir-${date}`,
      filedDate: date,
      isSameDayDirectorGroup: entries.length > 1,
      entries,
    });
  }

  groups.sort((a, b) => a.filedDate.localeCompare(b.filedDate));
  return groups;
}

function getEventIcon(form: string) {
  const lower = form.trim().toLowerCase();
  if (lower === 'incorporation') return Building2;
  if (lower === 'share allotment') return Coins;
  if (lower === 'loan registered' || lower === 'loan repaid') return Landmark;
  if (lower === 'director joined') return UserPlus;
  if (lower === 'director left') return UserMinus;
  return FileText;
}

export function CompanyJourney({ report, onInspectFiling }: CompanyJourneyProps) {
  const [order, setOrder] = useState<'asc' | 'desc'>('asc');
  const [expandedYears, setExpandedYears] = useState<Set<string>>(() => new Set());

  const { financialYears } = report.derived;

  const orderedYears = useMemo<FinancialYearMetrics[]>(
    () => (order === 'asc' ? [...financialYears] : [...financialYears].reverse()),
    [financialYears, order],
  );

  const toggleYear = (fy: string) => {
    setExpandedYears((prev) => {
      const next = new Set(prev);
      if (next.has(fy)) next.delete(fy);
      else next.add(fy);
      return next;
    });
  };

  return (
    <section
      id="timeline"
      aria-labelledby="timeline-heading"
      className="scroll-mt-20 border-t border-[#E5E2DB] pt-10 pb-10"
    >
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 id="timeline-heading" className="font-serif text-2xl font-semibold text-[#182C44]">
            Company Journey
          </h2>
          <p className="text-sm text-[#606B79]">
            Year-by-year filings grouped on the April–March financial calendar. Event dates reflect
            filing dates, not confirmed legal effective dates.
          </p>
        </div>

        {financialYears.length > 1 && (
          <button
            type="button"
            onClick={() => setOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            aria-pressed={order === 'desc'}
            className="inline-flex w-fit shrink-0 items-center gap-1.5 rounded-lg border border-[#E5E2DB] bg-white px-3 py-1.5 text-xs font-medium text-[#182C44] hover:border-[#182C44]"
          >
            <ArrowDownUp className="h-3.5 w-3.5 text-[#966533]" aria-hidden="true" />
            <span>{order === 'asc' ? 'Oldest first' : 'Newest first'}</span>
          </button>
        )}
      </div>

      {orderedYears.length === 0 ? (
        <div className="rounded-xl border border-[#E5E2DB] bg-white p-6 text-sm text-[#606B79]">
          No financial year timeline entries are available in this dataset.
        </div>
      ) : (
        <ol className="relative space-y-5 border-l border-[#E5E2DB] pl-5 sm:pl-7">
          {orderedYears.map((fy) => {
            const eventGroups = groupCorporateEvents(fy.events);
            const isExpanded = expandedYears.has(fy.financialYear);
            const priorAr = getPriorAnnualReturn(financialYears, fy.financialYear);
            const headline = buildYearHeadline(fy, financialYears);

            const nodeColorClass = fy.hasSuspiciousVariation || fy.accountsStatus === 'conflict'
              ? 'border-[#96600E] bg-[#F2EBDF]'
              : fy.accountsStatus === 'revised'
                ? 'border-[#966533] bg-[#966533]'
                : fy.accountsStatus === 'missing'
                  ? 'border-[#A69E8E] bg-[#F8F7F3]'
                  : 'border-[#182C44] bg-[#182C44]';

            return (
              <li key={fy.financialYear} className="relative">
                <span
                  aria-hidden="true"
                  className={`absolute -left-[25px] top-5 h-2.5 w-2.5 rounded-full border-2 sm:-left-[33px] ${nodeColorClass}`}
                />

                <article
                  className={`rounded-xl border bg-white p-4 sm:p-5 ${
                    fy.hasSuspiciousVariation
                      ? 'border-[#DFC69B]'
                      : fy.accountsStatus === 'missing'
                        ? 'border-dashed border-[#D5CFC3] bg-[#FFFFFF]'
                        : 'border-[#E5E2DB]'
                  }`}
                >
                  {/* Top FY header row */}
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className="whitespace-nowrap text-xs font-semibold tracking-[0.04em] text-[#966533] uppercase tabular-nums">
                          FY {fy.financialYear}
                        </span>
                        <span className="text-xs text-[#606B79]">
                          · {getAccountsStatusLabel(fy.accountsStatus)}
                        </span>
                        {fy.isPotentiallyPartialYear && (
                          <span className="text-xs text-[#606B79]">· Potentially partial year</span>
                        )}
                      </div>
                      <h3 className="font-serif text-lg font-semibold text-[#182C44]">
                        {headline}
                      </h3>
                    </div>

                    {/* Concise revenue / profit summary */}
                    {fy.revenue && fy.profit ? (
                      <div className="flex shrink-0 flex-wrap gap-x-5 gap-y-1 text-xs tabular-nums sm:text-right">
                        <div>
                          <div className="text-[#606B79]">Revenue</div>
                          <div className="text-sm font-semibold text-[#182C44]">
                            {formatCurrencyShort(fy.revenue.paise)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#606B79]">
                            {fy.profitDirection === 'loss' ? 'Loss' : 'Profit'}
                          </div>
                          <div
                            className={`text-sm font-semibold ${
                              fy.profit.paise < 0n
                                ? 'text-[#AD4046]'
                                : fy.profit.paise > 0n
                                  ? 'text-[#237458]'
                                  : 'text-[#242A31]'
                            }`}
                          >
                            {formatCurrencyShort(fy.profit.paise)}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[#606B79]">
                        {fy.accountsStatus === 'missing'
                          ? 'Accounts not supplied'
                          : fy.accountsStatus === 'conflict'
                            ? 'Conflicting accounts unavailable'
                            : 'Accounts excluded (invalid data)'}
                      </p>
                    )}
                  </div>

                  {/* Warning strip inside flagged years */}
                  {fy.hasSuspiciousVariation && (
                    <p className="mt-3 flex items-start gap-2 rounded-lg border border-[#E5D4B3] bg-[#F2EBDF]/70 px-3 py-2 text-xs text-[#96600E]">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Unusual reported shift shown as originally reported pending manual
                        verification; affected growth comparisons are unavailable.
                      </span>
                    </p>
                  )}

                  {/* Corporate events, revised accounts & annual return snapshots */}
                  {(eventGroups.length > 0 ||
                    fy.accountsStatus === 'revised' ||
                    fy.annualReturnStatus === 'present') && (
                    <ul className="mt-3.5 space-y-2 border-t border-[#E5E2DB] pt-3 text-xs text-[#242A31]">
                      {fy.accountsStatus === 'revised' && fy.traceability.selectedAccountsFilingId && (
                        <li className="flex flex-wrap items-start gap-2">
                          <FileCheck2
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#966533]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0 flex-1">
                            <span>
                              Selected revised accounts{' '}
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectFiling(fy.traceability.selectedAccountsFilingId!)
                                }
                                className="font-medium text-[#182C44] underline decoration-[#E5E2DB] underline-offset-2 hover:text-[#966533]"
                              >
                                {fy.traceability.selectedAccountsFilingId}
                              </button>
                              {fy.activeAccountsFiledDate
                                ? ` (filed ${formatReadableDate(fy.activeAccountsFiledDate)})`
                                : ''}
                              {fy.traceability.supersededAccountsFilingIds.length > 0 && (
                                <span className="text-[#606B79]">
                                  , superseding{' '}
                                  {fy.traceability.supersededAccountsFilingIds.join(', ')}
                                </span>
                              )}
                              .
                            </span>
                          </div>
                        </li>
                      )}

                      {eventGroups.map((group) => {
                        if (group.isSameDayDirectorGroup) {
                          return (
                            <li
                              key={group.key}
                              className="rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-2.5"
                            >
                              <div className="flex items-start gap-2">
                                <Users
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#182C44]"
                                  aria-hidden="true"
                                />
                                <div className="min-w-0 flex-1 space-y-1">
                                  <p className="font-medium text-[#182C44]">
                                    Director changes filed on {formatReadableDate(group.filedDate)}
                                    <span className="ml-1.5 font-normal text-[#606B79]">
                                      (same filing date — intra-day order not specified)
                                    </span>
                                  </p>
                                  <ul className="space-y-1 pl-1">
                                    {group.entries.map((entry) => {
                                      const Icon = getEventIcon(entry.form);
                                      return (
                                        <li
                                          key={entry.entryId}
                                          className="flex flex-wrap items-center gap-1.5"
                                        >
                                          <Icon
                                            className="h-3.5 w-3.5 shrink-0 text-[#606B79]"
                                            aria-hidden="true"
                                          />
                                          <span>{entry.summary}</span>
                                          <button
                                            type="button"
                                            onClick={() => onInspectFiling(entry.filingId)}
                                            className="font-mono text-[11px] text-[#966533] underline decoration-[#E5E2DB] underline-offset-2 hover:text-[#182C44]"
                                          >
                                            {entry.filingId}
                                          </button>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                </div>
                              </div>
                            </li>
                          );
                        }

                        const entry = group.entries[0]!;
                        const Icon = getEventIcon(entry.form);
                        return (
                          <li key={group.key} className="flex flex-wrap items-start gap-2">
                            <Icon
                              className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                                entry.flaggedForReview ? 'text-[#96600E]' : 'text-[#606B79]'
                              }`}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <span className="font-medium text-[#182C44]">
                                {formatReadableDate(entry.filedDate)}:
                              </span>{' '}
                              <span>{entry.summary}</span>{' '}
                              <button
                                type="button"
                                onClick={() => onInspectFiling(entry.filingId)}
                                className="font-mono text-[11px] text-[#966533] underline decoration-[#E5E2DB] underline-offset-2 hover:text-[#182C44]"
                              >
                                {entry.filingId}
                              </button>
                              {entry.flaggedForReview && (
                                <span className="ml-1.5 text-[11px] font-medium text-[#96600E]">
                                  (flagged for review)
                                </span>
                              )}
                            </div>
                          </li>
                        );
                      })}

                      {fy.annualReturnStatus === 'present' &&
                        fy.shareholders !== null &&
                        fy.traceability.annualReturnFilingId && (
                          <li className="flex flex-wrap items-start gap-2">
                            <Users
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#606B79]"
                              aria-hidden="true"
                            />
                            <span>
                              Annual return reports{' '}
                              <strong className="font-medium text-[#182C44]">
                                {fy.shareholders} shareholder{fy.shareholders === 1 ? '' : 's'}
                              </strong>
                              {priorAr && priorAr.shareholders !== fy.shareholders && (
                                <span className="text-[#606B79]">
                                  {' '}
                                  ({fy.shareholders > priorAr.shareholders ? '+' : ''}
                                  {fy.shareholders - priorAr.shareholders} since FY{' '}
                                  {priorAr.financialYear} return)
                                </span>
                              )}{' '}
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectFiling(fy.traceability.annualReturnFilingId!)
                                }
                                className="font-mono text-[11px] text-[#966533] underline decoration-[#E5E2DB] underline-offset-2 hover:text-[#182C44]"
                              >
                                {fy.traceability.annualReturnFilingId}
                              </button>
                            </span>
                          </li>
                        )}
                    </ul>
                  )}

                  {/* Footer controls: source links & expandable details */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E2DB] pt-2.5 text-xs">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[#606B79]">
                      {fy.traceability.selectedAccountsFilingId && (
                        <button
                          type="button"
                          onClick={() =>
                            onInspectFiling(fy.traceability.selectedAccountsFilingId!)
                          }
                          className="font-medium text-[#182C44] hover:text-[#966533]"
                        >
                          Accounts: {fy.traceability.selectedAccountsFilingId}
                        </button>
                      )}
                      {fy.traceability.excludedAccountsFilingIds.map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onInspectFiling(id)}
                          className="font-medium text-[#96600E] hover:text-[#182C44]"
                        >
                          Excluded: {id}
                        </button>
                      ))}
                      {fy.traceability.conflictingAccountsFilingIds.map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onInspectFiling(id)}
                          className="font-medium text-[#96600E] hover:text-[#182C44]"
                        >
                          Conflict: {id}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleYear(fy.financialYear)}
                      aria-expanded={isExpanded}
                      className="inline-flex items-center gap-1 font-medium text-[#606B79] hover:text-[#182C44]"
                    >
                      <span>{isExpanded ? 'Hide details' : 'Show details'}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 space-y-2 rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-3 text-xs text-[#242A31]">
                      {fy.revenue && fy.profit ? (
                        <>
                          <p className="tabular-nums">
                            <strong>Converted to INR:</strong> Revenue{' '}
                            {formatExactCurrencyDisplay(fy.revenue.paise)} ·{' '}
                            {fy.profitDirection === 'loss' ? 'Loss ' : 'Profit '}
                            {formatExactCurrencyDisplay(fy.profit.paise)}
                            {fy.profitMarginPercent !== null
                              ? ` · Margin ${formatPercentDisplay(fy.profitMarginPercent)}`
                              : ''}
                          </p>
                          {fy.originalRevenue && (
                            <p>
                              <strong>Original reported:</strong> Revenue{' '}
                              {fy.originalRevenue.value} {fy.originalRevenue.unit}, Profit{' '}
                              {fy.originalProfit?.value} {fy.originalProfit?.unit}
                            </p>
                          )}
                          {fy.activeAccountsFiledDate && (
                            <p className="text-[#606B79]">
                              Accounts filing date: {formatReadableDate(fy.activeAccountsFiledDate)}
                            </p>
                          )}
                          {fy.yoyRevenue.previousFinancialYear && (
                            <p>
                              <strong>Year-on-year revenue:</strong>{' '}
                              <NoWrapFyText
                                text={
                                  fy.yoyRevenue.description ??
                                  explainUnavailableComparison(
                                    fy.yoyRevenue.percentUnavailableReason,
                                  )
                                }
                              />
                            </p>
                          )}
                          {fy.yoyProfit.previousFinancialYear && (
                            <p>
                              <strong>Year-on-year result:</strong>{' '}
                              <NoWrapFyText
                                text={
                                  fy.yoyProfit.description ??
                                  explainUnavailableComparison(
                                    fy.yoyProfit.percentUnavailableReason,
                                  )
                                }
                              />
                            </p>
                          )}
                        </>
                      ) : fy.excludedAccountsRecords.length > 0 ? (
                        fy.excludedAccountsRecords.map((excl) => (
                          <p key={`${excl.filingId ?? excl.sourceIndex}`}>
                            <strong>Excluded filing {excl.filingId ?? ''}:</strong>{' '}
                            {excl.explanation}
                          </p>
                        ))
                      ) : (
                        <p className="text-[#606B79]">
                          No financial accounts figures are available for FY {fy.financialYear}.
                        </p>
                      )}
                    </div>
                  )}
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
