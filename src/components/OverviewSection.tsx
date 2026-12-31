import { AlertTriangle, ArrowRight, Info } from 'lucide-react';
import type { ProcessedCompanyReport } from '../types/filings';
import {
  buildExecutiveSummaryParagraphs,
  formatReadableDate,
  getCategoryLabel,
  getIncorporationRecord,
} from '../utils/presentation';
import { NoWrapFyText } from './NoWrapFyText';

interface OverviewSectionProps {
  report: ProcessedCompanyReport;
  onJumpToDataQuality: (findingId?: string) => void;
  onInspectFiling: (filingId: string) => void;
}

export function OverviewSection({
  report,
  onJumpToDataQuality,
  onInspectFiling,
}: OverviewSectionProps) {
  const { source, derived } = report;
  const { coverage, summary, dataQuality } = derived;
  const incorporation = getIncorporationRecord(report);
  const summaryParagraphs = buildExecutiveSummaryParagraphs(report);

  const reviewFindings = dataQuality.findings.filter((f) => f.status === 'needs_review');
  const latestCoverageDiffersFromAccounts =
    coverage.endFinancialYear !== null &&
    summary.latestReportedAccountsYear !== null &&
    coverage.endFinancialYear !== summary.latestReportedAccountsYear;

  const isIllustrative = Boolean(source.note && source.note.trim().length > 0);

  return (
    <section
      id="overview"
      aria-labelledby="company-heading"
      className="scroll-mt-20 pt-8 pb-8 sm:pt-10 sm:pb-10"
    >
      <div className="space-y-6">
        {/* Title & metadata */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-medium text-[#606B79]">
            <span className="tracking-[0.06em] text-[#966533] uppercase">
              Corporate Filing Brief
            </span>
            {isIllustrative && (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E2DB] bg-[#F2EBDF] px-2.5 py-0.5 text-[11px] font-medium text-[#606B79]">
                <Info className="h-3 w-3 shrink-0 text-[#966533]" aria-hidden="true" />
                <span>Illustrative sample dataset</span>
              </span>
            )}
          </div>

          <h1
            id="company-heading"
            className="min-w-0 max-w-4xl break-words font-serif text-[28px] leading-[1.18] font-semibold tracking-[-0.02em] text-[#182C44] sm:text-[36px]"
          >
            {source.company ?? 'Unnamed Company'}
          </h1>

          {/* Structured corporate metadata row */}
          <dl className="grid grid-cols-1 gap-4 border-y border-[#E5E2DB] py-4 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-xs font-medium text-[#606B79]">Incorporation filing date</dt>
              <dd className="mt-1 flex flex-wrap items-baseline gap-2 text-sm font-medium text-[#242A31]">
                <span className="tabular-nums">
                  {incorporation ? formatReadableDate(incorporation.filedDate) : 'Not supplied'}
                </span>
                {incorporation && (
                  <button
                    type="button"
                    onClick={() => onInspectFiling(incorporation.id)}
                    className="text-xs font-medium text-[#966533] underline decoration-[#E5E2DB] underline-offset-2 hover:text-[#182C44]"
                  >
                    {incorporation.id}
                  </button>
                )}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-xs font-medium text-[#606B79]">Reporting coverage</dt>
              <dd className="mt-1 text-sm font-medium text-[#242A31] tabular-nums">
                {coverage.startFinancialYear && coverage.endFinancialYear ? (
                  <>
                    <span className="whitespace-nowrap">FY {coverage.startFinancialYear}</span>
                    {' – '}
                    <span className="whitespace-nowrap">FY {coverage.endFinancialYear}</span>
                  </>
                ) : (
                  'No financial years'
                )}
                {coverage.totalYears > 0 && (
                  <span className="ml-1.5 text-xs font-normal text-[#606B79]">
                    ({coverage.totalYears} {coverage.totalYears === 1 ? 'year' : 'years'})
                  </span>
                )}
              </dd>
            </div>

            <div className="min-w-0">
              <dt className="text-xs font-medium text-[#606B79]">Latest reported accounts</dt>
              <dd className="mt-1 text-sm font-medium text-[#242A31] tabular-nums">
                {summary.latestReportedAccountsYear ? (
                  <span className="whitespace-nowrap">FY {summary.latestReportedAccountsYear}</span>
                ) : (
                  'No valid accounts'
                )}
                {latestCoverageDiffersFromAccounts && (
                  <span className="block text-xs font-normal text-[#96600E]">
                    Later coverage through{' '}
                    <span className="whitespace-nowrap">FY {coverage.endFinancialYear}</span> lacks
                    valid accounts
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </div>

        {/* Executive Summary Sheet */}
        <div className="rounded-xl border border-[#E5E2DB] bg-white p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 max-w-3xl space-y-2.5">
              <h2 className="text-xs font-semibold tracking-[0.06em] text-[#606B79] uppercase">
                Executive Summary
              </h2>
              <p className="text-[15px] leading-[1.65] text-[#242A31]">
                <NoWrapFyText text={summaryParagraphs.journey} />
              </p>
              {summaryParagraphs.currentAndLimitations.length > 0 && (
                <p className="text-[15px] leading-[1.65] text-[#242A31]">
                  {summaryParagraphs.currentAndLimitations.map((segment, idx) =>
                    segment.strong ? (
                      <strong key={idx} className="font-semibold text-[#182C44] tabular-nums">
                        {segment.text}
                      </strong>
                    ) : (
                      <NoWrapFyText key={idx} text={segment.text} />
                    ),
                  )}
                </p>
              )}
              {source.note && (
                <p className="pt-0.5 text-xs text-[#606B79]">Source note: {source.note}</p>
              )}
            </div>

            {dataQuality.summary.total > 0 && (
              <div className="shrink-0 rounded-lg border border-[#E5E2DB] bg-[#F8F7F3] p-4 lg:w-[270px]">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className={`mt-0.5 h-4 w-4 shrink-0 ${
                      reviewFindings.length > 0 ? 'text-[#96600E]' : 'text-[#606B79]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-2">
                    <p className="text-xs font-semibold text-[#182C44]">
                      {reviewFindings.length > 0
                        ? `${reviewFindings.length} ${reviewFindings.length === 1 ? 'item needs' : 'items need'} verification`
                        : `${dataQuality.summary.total} transparency note${dataQuality.summary.total === 1 ? '' : 's'}`}
                    </p>
                    {reviewFindings.length > 0 && (
                      <ul className="space-y-1.5 text-xs leading-snug text-[#606B79]">
                        {reviewFindings.slice(0, 3).map((finding) => (
                          <li key={finding.id} className="break-words">
                            <button
                              type="button"
                              onClick={() => onJumpToDataQuality(finding.id)}
                              className="text-left text-[#242A31] underline decoration-[#E5E2DB] underline-offset-2 hover:text-[#182C44]"
                            >
                              {getCategoryLabel(finding.category)}
                              {finding.relatedFinancialYear && (
                                <>
                                  {' '}
                                  <span className="whitespace-nowrap">
                                    (FY {finding.relatedFinancialYear})
                                  </span>
                                </>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                    <button
                      type="button"
                      onClick={() => onJumpToDataQuality()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#182C44] underline decoration-[#E5E2DB] underline-offset-2 hover:text-[#966533]"
                    >
                      <span>Review data reliability</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
