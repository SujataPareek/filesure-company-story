import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Info, X } from 'lucide-react';
import type {
  NormalizedFilingRecord,
  ProcessedCompanyReport,
  QuarantinedRecord,
} from '../types/filings';
import {
  buildRevisionComparison,
  findFindingsForFiling,
  formatCurrencyShort,
  formatExactCurrencyDisplay,
  formatPercentDisplay,
  formatReadableDate,
  getCategoryLabel,
  getReconciliationStatusLabel,
  getStatusLabel,
  safeJsonStringify,
} from '../utils/presentation';

export interface DrawerTarget {
  filingId: string | null;
  recordKey: string | null;
  sourceIndex: number | null;
}

interface SourceDetailDrawerProps {
  report: ProcessedCompanyReport;
  target: DrawerTarget | null;
  onClose: () => void;
  onSelectFilingId: (filingId: string) => void;
}

export function SourceDetailDrawer({
  report,
  target,
  onClose,
  onSelectFilingId,
}: SourceDetailDrawerProps) {
  const [showRawJson, setShowRawJson] = useState(false);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const openerRef = useRef<HTMLElement | null>(null);

  // Full keyboard focus containment (Tab / Shift+Tab wrap), Escape to close, and focus restoration
  useEffect(() => {
    if (!target) return;
    openerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setShowRawJson(false);

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 0);

    const getFocusableElements = (): HTMLElement[] => {
      const panel = panelRef.current;
      if (!panel) return [];
      const selector = [
        'a[href]',
        'button:not([disabled])',
        'input:not([disabled])',
        'select:not([disabled])',
        'textarea:not([disabled])',
        '[tabindex]:not([tabindex="-1"])',
      ].join(',');
      return [...panel.querySelectorAll<HTMLElement>(selector)].filter(
        (el) => el.offsetParent !== null,
      );
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }

      if (event.key === 'Tab') {
        const focusables = getFocusableElements();
        if (focusables.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const insidePanel = active !== null && panelRef.current?.contains(active);

        if (event.shiftKey) {
          if (!insidePanel || active === first) {
            event.preventDefault();
            last.focus();
          }
        } else if (!insidePanel || active === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = prevOverflow;
      openerRef.current?.focus();
    };
  }, [target, onClose]);

  const resolved = useMemo(() => {
    if (!target) return null;

    let matchingNormalized: NormalizedFilingRecord[] = [];
    let matchingQuarantined: QuarantinedRecord | null = null;

    if (target.recordKey) {
      const exact = report.normalized.records.find((r) => r.recordKey === target.recordKey);
      if (exact) matchingNormalized = [exact];
    }
    if (matchingNormalized.length === 0 && target.filingId) {
      matchingNormalized = report.normalized.records.filter((r) => r.id === target.filingId);
    }

    if (matchingNormalized.length === 0 && target.sourceIndex !== null) {
      matchingQuarantined =
        report.normalized.quarantinedRecords.find((q) => q.sourceIndex === target.sourceIndex) ??
        null;
    }
    if (matchingNormalized.length === 0 && !matchingQuarantined && target.filingId) {
      matchingQuarantined =
        report.normalized.quarantinedRecords.find((q) => q.filingId === target.filingId) ?? null;
    }

    const primaryNorm = matchingNormalized[0] ?? null;
    const allSourceIndices = matchingNormalized.length > 0
      ? matchingNormalized.flatMap((r) => r.sourceIndices)
      : matchingQuarantined
        ? [matchingQuarantined.sourceIndex]
        : [];

    const filingId = primaryNorm?.id ?? matchingQuarantined?.filingId ?? target.filingId;
    const relatedFindings = findFindingsForFiling(
      report.derived.dataQuality.findings,
      filingId,
      allSourceIndices,
    );

    // Build revision comparisons when inspecting a revised OR superseded Accounts filing
    const revisionPairs: Array<{
      original: NormalizedFilingRecord;
      revised: NormalizedFilingRecord;
    }> = [];
    if (primaryNorm && primaryNorm.payload.kind === 'accounts') {
      if (primaryNorm.supersedesIds.length > 0) {
        for (const oldId of primaryNorm.supersedesIds) {
          const oldRec = report.normalized.records.find((r) => r.id === oldId);
          if (oldRec) revisionPairs.push({ original: oldRec, revised: primaryNorm });
        }
      } else if (primaryNorm.supersededById) {
        const revRec = report.normalized.records.find((r) => r.id === primaryNorm.supersededById);
        if (revRec) revisionPairs.push({ original: primaryNorm, revised: revRec });
      }
    }

    const rawSnapshots = allSourceIndices
      .map((idx) => report.source.records.find((s) => s.sourceIndex === idx)?.raw)
      .filter((r) => r !== undefined);

    return {
      filingId,
      matchingNormalized,
      primaryNorm,
      matchingQuarantined,
      relatedFindings,
      revisionPairs,
      rawSnapshots,
    };
  }, [report, target]);

  if (!target || !resolved) return null;

  const {
    filingId,
    matchingNormalized,
    primaryNorm,
    matchingQuarantined,
    relatedFindings,
    revisionPairs,
    rawSnapshots,
  } = resolved;

  const titleText = filingId
    ? `Filing ${filingId}`
    : matchingQuarantined
      ? `Excluded row #${matchingQuarantined.sourceIndex + 1}`
      : 'Source Filing';

  const hasMultipleConflictingVariants = matchingNormalized.length > 1;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-drawer-title"
    >
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close source details"
        onClick={onClose}
        className="fixed inset-0 bg-[#182C44]/35"
      />

      {/* Drawer Panel */}
      <div
        ref={panelRef}
        className="relative z-10 flex h-full w-full max-w-[540px] flex-col border-l border-[#E5E2DB] bg-white"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E5E2DB] px-5 py-4 sm:px-6">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-[0.06em] text-[#966533] uppercase">
              Source Traceability
            </p>
            <h2
              id="source-drawer-title"
              className="mt-0.5 truncate font-serif text-xl font-semibold text-[#182C44]"
            >
              {titleText}
            </h2>
            {primaryNorm && (
              <p className="mt-0.5 text-xs text-[#606B79]">
                {primaryNorm.form}
                {primaryNorm.timelineFinancialYear ? ` · FY ${primaryNorm.timelineFinancialYear}` : ''}
              </p>
            )}
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E2DB] bg-white text-[#182C44] hover:bg-[#F8F7F3]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-xs leading-relaxed text-[#242A31] sm:px-6">
          {/* Case 1: Quarantined/excluded raw record */}
          {matchingQuarantined && !primaryNorm && (
            <div className="space-y-4">
              <div className="rounded-lg border border-[#E6C7C9] bg-[#FAF1F1] p-3.5 text-[#AD4046]">
                <p className="font-semibold">
                  Excluded — {getCategoryLabel(matchingQuarantined.issueCategory)}
                </p>
                <p className="mt-1 text-[#242A31]">
                  {matchingQuarantined.reasons.join(' ')}
                </p>
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-3.5">
                <div>
                  <dt className="text-[#606B79]">Reported form</dt>
                  <dd className="mt-0.5 font-medium text-[#182C44]">
                    {matchingQuarantined.form ?? 'Unavailable'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#606B79]">Financial year</dt>
                  <dd className="mt-0.5 font-medium text-[#182C44]">
                    {matchingQuarantined.financialYear ?? 'Unavailable'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#606B79]">Original filing date</dt>
                  <dd className="mt-0.5 font-medium text-[#182C44]">
                    {typeof matchingQuarantined.originalValues?.filed === 'string'
                      ? matchingQuarantined.originalValues.filed
                      : 'Missing / invalid'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#606B79]">Original unit</dt>
                  <dd className="mt-0.5 font-medium text-[#182C44]">
                    {matchingQuarantined.originalValues?.unit ?? '—'}
                  </dd>
                </div>
                {matchingQuarantined.originalValues?.revenue !== undefined && (
                  <div>
                    <dt className="text-[#606B79]">Preserved revenue</dt>
                    <dd className="mt-0.5 font-medium tabular-nums">
                      {matchingQuarantined.originalValues.revenue}{' '}
                      {matchingQuarantined.originalValues.unit ?? ''}
                    </dd>
                  </div>
                )}
                {matchingQuarantined.originalValues?.profit !== undefined && (
                  <div>
                    <dt className="text-[#606B79]">Preserved profit</dt>
                    <dd className="mt-0.5 font-medium tabular-nums">
                      {matchingQuarantined.originalValues.profit}{' '}
                      {matchingQuarantined.originalValues.unit ?? ''}
                    </dd>
                  </div>
                )}
              </dl>
            </div>
          )}

          {/* Case 2: Normalized record (or multiple conflicting variants for the same ID) */}
          {matchingNormalized.map((rec, variantIdx) => (
            <div
              key={rec.recordKey}
              className={`space-y-4 ${
                hasMultipleConflictingVariants
                  ? 'rounded-lg border border-[#DFC69B] bg-[#F2EBDF]/35 p-4'
                  : ''
              }`}
            >
              {hasMultipleConflictingVariants && (
                <p className="font-semibold text-[#96600E]">
                  Conflicting variant {variantIdx + 1} of {matchingNormalized.length}
                </p>
              )}

              <dl className="grid grid-cols-2 gap-3 rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-3.5">
                <div>
                  <dt className="text-[#606B79]">Status</dt>
                  <dd className="mt-0.5 font-semibold text-[#182C44]">
                    {getReconciliationStatusLabel(rec.reconciliationStatus)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#606B79]">Filing date</dt>
                  <dd className="mt-0.5 font-medium text-[#182C44] tabular-nums">
                    {formatReadableDate(rec.filedDate)}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#606B79]">Financial year</dt>
                  <dd className="mt-0.5 font-medium text-[#182C44] tabular-nums">
                    {rec.timelineFinancialYear ? `FY ${rec.timelineFinancialYear}` : '—'}
                    <span className="block text-[11px] font-normal text-[#606B79]">
                      {rec.financialYearSource === 'explicit_field'
                        ? 'Explicit in filing'
                        : 'Derived from filing date (Apr–Mar)'}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt className="text-[#606B79]">Source rows</dt>
                  <dd className="mt-0.5 font-medium text-[#182C44] tabular-nums">
                    {rec.sourceIndices.length > 1
                      ? `${rec.sourceIndices.length} merged duplicate rows`
                      : `Row #${(rec.sourceIndices[0] ?? 0) + 1}`}
                  </dd>
                </div>
              </dl>

              {rec.statusReason && (
                <p className="rounded-lg border border-[#E5E2DB] bg-white px-3 py-2 text-[#606B79]">
                  {rec.statusReason}
                </p>
              )}

              {/* Original vs Normalized Comparison */}
              <div className="space-y-2">
                <h3 className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                  Originally Reported vs. INR Values
                </h3>
                {rec.payload.kind === 'accounts' && (
                  <div className="overflow-hidden rounded-lg border border-[#E5E2DB]">
                    <table className="w-full divide-y divide-[#E5E2DB] text-left">
                      <thead className="bg-[#F8F7F3] text-[11px] text-[#606B79]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Field</th>
                          <th className="px-3 py-2 font-medium">Originally reported</th>
                          <th className="px-3 py-2 font-medium">Converted to INR</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E2DB] tabular-nums">
                        <tr>
                          <td className="px-3 py-2 text-[#606B79]">Revenue</td>
                          <td className="px-3 py-2">
                            {rec.originalValues.revenue} {rec.originalValues.unit}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#182C44]">
                            {rec.payload.revenue
                              ? `${formatExactCurrencyDisplay(rec.payload.revenue.paise)} (${formatCurrencyShort(rec.payload.revenue.paise)})`
                              : 'Unavailable'}
                          </td>
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-[#606B79]">Profit / Loss</td>
                          <td className="px-3 py-2">
                            {rec.originalValues.profit} {rec.originalValues.unit}
                          </td>
                          <td
                            className={`px-3 py-2 font-medium ${
                              rec.payload.profit && rec.payload.profit.paise < 0n
                                ? 'text-[#AD4046]'
                                : 'text-[#182C44]'
                            }`}
                          >
                            {rec.payload.profit
                              ? `${formatExactCurrencyDisplay(rec.payload.profit.paise)} (${formatCurrencyShort(rec.payload.profit.paise)})`
                              : 'Unavailable'}
                          </td>
                        </tr>
                        {rec.payload.note && (
                          <tr>
                            <td className="px-3 py-2 text-[#606B79]">Note</td>
                            <td className="px-3 py-2" colSpan={2}>
                              {rec.payload.note}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {rec.payload.kind === 'incorporation' && (
                  <div className="space-y-1.5 rounded-lg border border-[#E5E2DB] p-3">
                    <p>
                      <strong>Initial directors:</strong> {rec.payload.directors.join(', ')}
                    </p>
                    <p className="tabular-nums">
                      <strong>Capital (INR):</strong>{' '}
                      {rec.payload.capital
                        ? formatExactCurrencyDisplay(rec.payload.capital.paise)
                        : 'Unavailable'}
                    </p>
                  </div>
                )}

                {rec.payload.kind === 'share_allotment' && (
                  <div className="space-y-1.5 rounded-lg border border-[#E5E2DB] p-3 tabular-nums">
                    <p>
                      <strong>Shares allotted:</strong>{' '}
                      {rec.payload.shares.toLocaleString('en-IN')}
                    </p>
                    <p>
                      <strong>Amount raised (INR):</strong>{' '}
                      {rec.payload.raised
                        ? formatExactCurrencyDisplay(rec.payload.raised.paise)
                        : 'Unavailable'}
                    </p>
                  </div>
                )}

                {(rec.payload.kind === 'loan_registered' ||
                  rec.payload.kind === 'loan_repaid') && (
                  <div className="space-y-1.5 rounded-lg border border-[#E5E2DB] p-3 tabular-nums">
                    <p>
                      <strong>Lender:</strong> {rec.payload.lender}
                    </p>
                    <p>
                      <strong>Amount (INR):</strong>{' '}
                      {rec.payload.amount
                        ? formatExactCurrencyDisplay(rec.payload.amount.paise)
                        : 'Unavailable'}
                    </p>
                    <p className="text-[11px] text-[#606B79]">
                      Note: No unique loan identifier is provided in the dataset.
                    </p>
                  </div>
                )}

                {rec.payload.kind === 'annual_return' && (
                  <div className="rounded-lg border border-[#E5E2DB] p-3 tabular-nums">
                    <strong>Shareholders reported:</strong> {rec.payload.shareholders}
                  </div>
                )}

                {(rec.payload.kind === 'director_joined' ||
                  rec.payload.kind === 'director_left') && (
                  <div className="rounded-lg border border-[#E5E2DB] p-3">
                    <strong>Director name:</strong> {rec.payload.name}
                  </div>
                )}

                {rec.payload.kind === 'other' && (
                  <div className="rounded-lg border border-[#E5E2DB] p-3 text-[#606B79]">
                    Unrecognized form type shown as originally reported. Expand the raw JSON record
                    below to inspect its fields.
                  </div>
                )}
              </div>

              {/* Merged Duplicate Details */}
              {rec.mergedOriginalValues.length > 0 && (
                <div className="rounded-lg border border-[#C8DDD5] bg-[#F1F6F4] p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold text-[#237458]">
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Merged duplicate snapshots ({rec.sourceIndices.length} rows)</span>
                  </div>
                  <p className="mt-1 text-[#242A31]">
                    Original filing dates seen:{' '}
                    {[rec.originalValues, ...rec.mergedOriginalValues]
                      .map((v) => String(v.filed ?? ''))
                      .join(', ')}{' '}
                    (all converted to {rec.filedDate}).
                  </p>
                </div>
              )}
            </div>
          ))}

          {/* Side-by-side Revised vs Original Comparison */}
          {revisionPairs.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                Revision Comparison (Original vs. Selected)
              </h3>
              {revisionPairs.map(({ original, revised }) => {
                const cmp = buildRevisionComparison(original, revised);
                if (!cmp) return null;
                return (
                  <div
                    key={`${cmp.originalId}-${cmp.revisedId}`}
                    className="overflow-hidden rounded-lg border border-[#DFC69B] bg-white"
                  >
                    <table className="w-full divide-y divide-[#E5E2DB] text-left tabular-nums">
                      <thead className="bg-[#F2EBDF]/60 text-[11px] text-[#606B79]">
                        <tr>
                          <th className="px-3 py-2 font-medium">Metric</th>
                          <th className="px-3 py-2 font-medium">
                            <button
                              type="button"
                              onClick={() => onSelectFilingId(cmp.originalId)}
                              className="underline underline-offset-2 hover:text-[#182C44]"
                            >
                              {cmp.originalId}
                            </button>{' '}
                            (superseded)
                          </th>
                          <th className="px-3 py-2 font-medium">
                            <button
                              type="button"
                              onClick={() => onSelectFilingId(cmp.revisedId)}
                              className="font-semibold text-[#182C44] underline underline-offset-2"
                            >
                              {cmp.revisedId}
                            </button>{' '}
                            (selected)
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E5E2DB]">
                        <tr>
                          <td className="px-3 py-2 text-[#606B79]">Filed</td>
                          <td className="px-3 py-2">{formatReadableDate(cmp.originalFiledDate)}</td>
                          <td className="px-3 py-2 font-medium text-[#182C44]">
                            {formatReadableDate(cmp.revisedFiledDate)}
                          </td>
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-[#606B79]">Revenue</td>
                          <td className="px-3 py-2">
                            {formatExactCurrencyDisplay(cmp.originalRevenuePaise)}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#182C44]">
                            {formatExactCurrencyDisplay(cmp.revisedRevenuePaise)}
                            <span className="block text-[11px] font-normal text-[#606B79]">
                              {cmp.revenueDeltaPaise >= 0n ? '+' : ''}
                              {formatExactCurrencyDisplay(cmp.revenueDeltaPaise)}
                              {cmp.revenueDeltaPercent !== null
                                ? ` (${formatPercentDisplay(cmp.revenueDeltaPercent, true)})`
                                : ''}
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-[#606B79]">Profit / Loss</td>
                          <td className="px-3 py-2">
                            {formatExactCurrencyDisplay(cmp.originalProfitPaise)}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#182C44]">
                            {formatExactCurrencyDisplay(cmp.revisedProfitPaise)}
                            <span className="block text-[11px] font-normal text-[#606B79]">
                              {cmp.profitDeltaPaise >= 0n ? '+' : ''}
                              {formatExactCurrencyDisplay(cmp.profitDeltaPaise)}
                              {cmp.profitDeltaPercent !== null
                                ? ` (${formatPercentDisplay(cmp.profitDeltaPercent, true)})`
                                : ''}
                            </span>
                          </td>
                        </tr>
                        <tr>
                          <td className="px-3 py-2 text-[#606B79]">Margin</td>
                          <td className="px-3 py-2">
                            {cmp.originalMarginPercent !== null
                              ? formatPercentDisplay(cmp.originalMarginPercent)
                              : '—'}
                          </td>
                          <td className="px-3 py-2 font-medium text-[#182C44]">
                            {cmp.revisedMarginPercent !== null
                              ? formatPercentDisplay(cmp.revisedMarginPercent)
                              : '—'}
                            {cmp.marginDeltaPp !== null && (
                              <span className="block text-[11px] font-normal text-[#606B79]">
                                {cmp.marginDeltaPp > 0 ? '+' : ''}
                                {cmp.marginDeltaPp.toFixed(2)} pp
                              </span>
                            )}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              })}
            </div>
          )}

          {/* Related Data Quality Findings */}
          {relatedFindings.length > 0 && (
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold tracking-[0.04em] text-[#606B79] uppercase">
                Related Reliability Notes
              </h3>
              <ul className="space-y-2">
                {relatedFindings.map((finding) => (
                  <li
                    key={finding.id}
                    className="rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-3"
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-[#182C44]">
                      {finding.status === 'needs_review' ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-[#96600E]" aria-hidden="true" />
                      ) : finding.status === 'auto_resolved' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-[#237458]" aria-hidden="true" />
                      ) : (
                        <Info className="h-3.5 w-3.5 text-[#606B79]" aria-hidden="true" />
                      )}
                      <span>{getCategoryLabel(finding.category)}</span>
                      <span className="font-normal text-[#606B79]">
                        · {getStatusLabel(finding.status)}
                      </span>
                    </div>
                    <p className="mt-1 text-[#242A31]">{finding.whatHappened}</p>
                    <p className="mt-1 text-[#606B79]">{finding.howItWasHandled}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Filing Date Methodology Note */}
          <p className="text-[11px] text-[#606B79]">
            All dates represent filing dates supplied in the dataset, not confirmed legal effective
            dates.
          </p>

          {/* Collapsible Raw JSON Record */}
          {rawSnapshots.length > 0 && (
            <div className="border-t border-[#E5E2DB] pt-3">
              <button
                type="button"
                onClick={() => setShowRawJson((prev) => !prev)}
                aria-expanded={showRawJson}
                className="inline-flex items-center gap-1.5 font-medium text-[#606B79] hover:text-[#182C44]"
              >
                <span>{showRawJson ? 'Hide raw JSON record' : 'View raw JSON record'}</span>
                {showRawJson ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              {showRawJson && (
                <pre className="mt-2 overflow-x-auto rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-3 font-mono text-[11px] text-[#242A31]">
                  {safeJsonStringify(rawSnapshots.length === 1 ? rawSnapshots[0] : rawSnapshots)}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
