import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Info,
  RotateCcw,
} from 'lucide-react';
import type {
  DataQualityCategory,
  DataQualityStatus,
  ProcessedCompanyReport,
} from '../types/filings';
import { getCategoryLabel, getStatusLabel } from '../utils/presentation';
import { NoWrapFyText } from './NoWrapFyText';

interface DataQualitySectionProps {
  report: ProcessedCompanyReport;
  focusedFindingRequest?: { id: string; nonce: number } | null;
  onInspectFiling: (filingId: string) => void;
}

const STATUS_STYLE: Readonly<
  Record<
    DataQualityStatus,
    { border: string; bg: string; text: string; iconColor: string }
  >
> = {
  needs_review: {
    border: 'border-[#DFC69B]',
    bg: 'bg-[#F2EBDF]/70',
    text: 'text-[#96600E]',
    iconColor: 'text-[#96600E]',
  },
  unavailable_information: {
    border: 'border-[#E5E2DB]',
    bg: 'bg-[#F8F7F3]',
    text: 'text-[#606B79]',
    iconColor: 'text-[#606B79]',
  },
  auto_resolved: {
    border: 'border-[#C8DDD5]',
    bg: 'bg-[#F1F6F4]',
    text: 'text-[#237458]',
    iconColor: 'text-[#237458]',
  },
};

function StatusIcon({ status, className }: { status: DataQualityStatus; className?: string }) {
  if (status === 'needs_review') {
    return <AlertTriangle className={className} aria-hidden="true" />;
  }
  if (status === 'auto_resolved') {
    return <CheckCircle2 className={className} aria-hidden="true" />;
  }
  return <Info className={className} aria-hidden="true" />;
}

export function DataQualitySection({
  report,
  focusedFindingRequest,
  onInspectFiling,
}: DataQualitySectionProps) {
  const { dataQuality, processingNotes } = report.derived;
  const { summary, findings } = dataQuality;

  const [statusFilter, setStatusFilter] = useState<'all' | DataQualityStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | DataQualityCategory>('all');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const firstReview = findings.find((f) => f.status === 'needs_review');
    return firstReview ? new Set([firstReview.id]) : new Set();
  });

  // When navigated from an Overview warning link, clear filters and expand that exact finding
  useEffect(() => {
    if (!focusedFindingRequest) return;
    setStatusFilter('all');
    setCategoryFilter('all');
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add(focusedFindingRequest.id);
      return next;
    });
  }, [focusedFindingRequest]);

  const presentCategories = useMemo(() => {
    const seen = new Set<DataQualityCategory>();
    for (const f of findings) seen.add(f.category);
    return [...seen].sort((a, b) => getCategoryLabel(a).localeCompare(getCategoryLabel(b)));
  }, [findings]);

  const filteredFindings = useMemo(
    () =>
      findings.filter((f) => {
        if (statusFilter !== 'all' && f.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && f.category !== categoryFilter) return false;
        return true;
      }),
    [findings, statusFilter, categoryFilter],
  );

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetFilters = () => {
    setStatusFilter('all');
    setCategoryFilter('all');
  };

  return (
    <section
      id="data-quality"
      aria-labelledby="data-quality-heading"
      className="scroll-mt-20 border-t border-[#E5E2DB] pt-10 pb-10"
    >
      <div className="mb-6 space-y-1">
        <h2
          id="data-quality-heading"
          className="font-serif text-2xl font-semibold text-[#182C44]"
        >
          How reliable is this information?
        </h2>
        <p className="max-w-3xl text-sm text-[#606B79]">
          Every gap, unusual change, and automated reconciliation step is recorded transparently so
          you can decide what needs manual verification before relying on a figure.
        </p>
      </div>

      {/* Three Count Summary Cards (no invented percentage score) */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'needs_review' ? 'all' : 'needs_review'))
          }
          aria-pressed={statusFilter === 'needs_review'}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition-colors ${
            statusFilter === 'needs_review'
              ? 'border-[#96600E] bg-[#F2EBDF]/80'
              : 'border-[#E5E2DB] bg-white hover:border-[#96600E]'
          }`}
        >
          <div>
            <p className="text-xs font-medium text-[#606B79]">Needs review</p>
            <p className="mt-1 text-2xl font-semibold text-[#96600E] tabular-nums">
              {summary.needsReviewCount}
            </p>
          </div>
          <AlertTriangle className="h-5 w-5 text-[#96600E]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) =>
              prev === 'unavailable_information' ? 'all' : 'unavailable_information',
            )
          }
          aria-pressed={statusFilter === 'unavailable_information'}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition-colors ${
            statusFilter === 'unavailable_information'
              ? 'border-[#182C44] bg-[#F2EBDF]/50'
              : 'border-[#E5E2DB] bg-white hover:border-[#182C44]'
          }`}
        >
          <div>
            <p className="text-xs font-medium text-[#606B79]">Information unavailable</p>
            <p className="mt-1 text-2xl font-semibold text-[#182C44] tabular-nums">
              {summary.unavailableInformationCount}
            </p>
          </div>
          <Info className="h-5 w-5 text-[#606B79]" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() =>
            setStatusFilter((prev) => (prev === 'auto_resolved' ? 'all' : 'auto_resolved'))
          }
          aria-pressed={statusFilter === 'auto_resolved'}
          className={`flex items-center justify-between rounded-xl border p-4 text-left transition-colors ${
            statusFilter === 'auto_resolved'
              ? 'border-[#237458] bg-[#F1F6F4]'
              : 'border-[#E5E2DB] bg-white hover:border-[#237458]'
          }`}
        >
          <div>
            <p className="text-xs font-medium text-[#606B79]">Automatically handled</p>
            <p className="mt-1 text-2xl font-semibold text-[#237458] tabular-nums">
              {summary.autoResolvedCount}
            </p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-[#237458]" aria-hidden="true" />
        </button>
      </div>

      {/* Category Filter Row */}
      {findings.length > 0 && (
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="dq-category-filter" className="text-xs font-medium text-[#606B79]">
              Filter by category
            </label>
            <select
              id="dq-category-filter"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | DataQualityCategory)}
              className="rounded-lg border border-[#E5E2DB] bg-white px-3 py-1.5 text-xs font-medium text-[#242A31] hover:border-[#182C44]"
            >
              <option value="all">All categories ({findings.length})</option>
              {presentCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {getCategoryLabel(cat)}
                </option>
              ))}
            </select>

            {(statusFilter !== 'all' || categoryFilter !== 'all') && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-[#606B79] hover:text-[#182C44]"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Clear filters</span>
              </button>
            )}
          </div>

          <p className="text-xs text-[#606B79] tabular-nums">
            Showing {filteredFindings.length} of {findings.length}{' '}
            {findings.length === 1 ? 'finding' : 'findings'}
          </p>
        </div>
      )}

      {/* Expandable Findings List */}
      {filteredFindings.length === 0 ? (
        <div className="rounded-xl border border-[#E5E2DB] bg-white p-6 text-center text-sm text-[#606B79]">
          <p>
            {findings.length === 0
              ? 'No data quality findings were flagged for this dataset.'
              : 'No findings match the selected filters.'}
          </p>
          {findings.length > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-3 rounded-lg border border-[#E5E2DB] bg-white px-3 py-1.5 text-xs font-medium text-[#182C44] hover:border-[#182C44]"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredFindings.map((finding) => {
            const isExpanded = expandedIds.has(finding.id);
            const style = STATUS_STYLE[finding.status];
            const categoryLabel = getCategoryLabel(finding.category);
            const statusLabel = getStatusLabel(finding.status);
            const contentId = `finding-panel-${finding.id}`;

            return (
              <article
                key={finding.id}
                className="overflow-hidden rounded-xl border border-[#E5E2DB] bg-white"
              >
                <button
                  type="button"
                  onClick={() => toggleExpanded(finding.id)}
                  aria-expanded={isExpanded}
                  aria-controls={contentId}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#F8F7F3]/70 sm:px-5"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <StatusIcon
                      status={finding.status}
                      className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`}
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <h3 className="text-sm font-semibold text-[#182C44]">{categoryLabel}</h3>
                        <span
                          className={`rounded border px-2 py-0.5 text-[11px] font-medium ${style.border} ${style.bg} ${style.text}`}
                        >
                          {statusLabel}
                        </span>
                        {finding.relatedFinancialYear && (
                          <span className="whitespace-nowrap text-xs text-[#606B79] tabular-nums">
                            FY {finding.relatedFinancialYear}
                          </span>
                        )}
                      </div>
                      {!isExpanded && (
                        <p className="line-clamp-2 text-[13px] leading-snug text-[#606B79]">
                          <NoWrapFyText text={finding.whatHappened} />
                        </p>
                      )}
                    </div>
                  </div>
                  <span className="mt-0.5 shrink-0 text-[#606B79]">
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <div
                    id={contentId}
                    className="space-y-4 border-t border-[#E5E2DB] bg-[#F8F7F3]/60 px-4 py-4 text-[13px] leading-relaxed text-[#242A31] sm:px-5"
                  >
                    <dl className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <div>
                        <dt className="font-semibold text-[#182C44]">What happened?</dt>
                        <dd className="mt-1">
                          <NoWrapFyText text={finding.whatHappened} />
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#182C44]">Why does it matter?</dt>
                        <dd className="mt-1">
                          <NoWrapFyText text={finding.whyItMatters} />
                        </dd>
                      </div>
                      <div>
                        <dt className="font-semibold text-[#182C44]">How was it handled?</dt>
                        <dd className="mt-1">
                          <NoWrapFyText text={finding.howItWasHandled} />
                        </dd>
                      </div>
                    </dl>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E5E2DB] pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[#182C44]">
                          Which source filings are involved?
                        </span>
                        {finding.relatedFilingIds.length > 0 ? (
                          finding.relatedFilingIds.map((id) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onInspectFiling(id)}
                              className="rounded-md border border-[#E5E2DB] bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#182C44] hover:border-[#182C44]"
                            >
                              {id}
                            </button>
                          ))
                        ) : (
                          <span className="text-[#606B79]">Dataset-level observation</span>
                        )}
                      </div>

                      {finding.requiresManualVerification && (
                        <span className="font-medium text-[#96600E]">
                          Manual verification recommended
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Informational Processing Notes (kept strictly distinct from warnings/anomalies) */}
      {processingNotes.length > 0 && (
        <div className="mt-6 rounded-xl border border-[#E5E2DB] bg-[#F2EBDF]/45 p-5">
          <div className="mb-3 flex items-center gap-2">
            <Info className="h-4 w-4 text-[#966533]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#182C44]">
              Processing Notes (Informational)
            </h3>
          </div>
          <p className="mb-3 text-xs text-[#606B79]">
            These notes explain how figures were standardized for consistency. They are not data
            errors or compliance warnings.
          </p>
          <ul className="space-y-3 text-xs leading-relaxed text-[#242A31]">
            {processingNotes.map((note) => (
              <li
                key={note.id}
                className="rounded-lg border border-[#E5E2DB] bg-white p-3.5"
              >
                <p className="font-semibold text-[#182C44]">
                  <NoWrapFyText text={note.title} />
                </p>
                <p className="mt-1 text-[#242A31]">
                  <NoWrapFyText text={note.explanation} />
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
