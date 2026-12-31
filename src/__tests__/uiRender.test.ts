import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import { DataQualitySection } from '../components/DataQualitySection';
import { FinancialHighlights } from '../components/FinancialHighlights';
import { OverviewSection } from '../components/OverviewSection';
import { SourceFilingExplorer } from '../components/SourceFilingExplorer';
import { NoticeState } from '../components/StateViews';
import { loadDefaultFilings } from '../data/loadFilings';
import { processFilings } from '../processing/processFilings';
import {
  buildExecutiveSummary,
  buildExecutiveSummaryParagraphs,
  buildExplorerRows,
  buildRevisionComparison,
  buildYearHeadline,
  computeActiveSectionId,
  paiseToChartNumber,
  pickChartScale,
} from '../utils/presentation';
import {
  FX1_CONFLICT_AND_REVISIONS,
  FX2_ZERO_REV_OFF_YEAR_ANOMALY_UNKNOWN_UNIT,
  FX4_EQUIV_DUPE_UNMARKED_FY_MULTI_GAP,
  FX5_MALFORMED_INVALID_DATE_TIE_LONG_NAME,
} from './qaFixtures';

const noop = () => {};

function stripTags(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('Phase 2 presentation & SSR rendering verification', () => {
  it('renders the full App for filings.json without raw internal tokens or invalid numbers', () => {
    const html = renderToStaticMarkup(createElement(App));
    const text = stripTags(html);

    expect(text).toContain('Company Story');
    expect(text).toContain('Tarangini Packaging Private Limited');
    expect(text).toContain('11 Jul 2016');
    expect(text).toContain('Illustrative sample dataset');
    expect(text).toContain('₹11.25 Cr');
    expect(text).toContain('₹11,24,60,000');
    expect(text).toContain('₹1.02 Cr');
    expect(text).toContain('9.10%');
    expect(text).toContain('How reliable is this information?');
    expect(text).toContain('Processing Notes (Informational)');

    // Must not leak internal snake_case enum strings, technical jargon, or unsupported terms
    for (const forbidden of [
      'suspicious_financial_variation',
      'missing_accounts_year',
      'loan_chronology_conflict',
      'unavailable_information',
      'invalid_unit',
      'semantic content',
      'integer paise',
      'row indices',
      'verbatim',
      'unavailable (null)',
      'Net profit as a share',
      'Equity share allotment',
      'percentage withheld',
      'NaN',
      'Infinity',
      'undefined',
    ]) {
      expect(text, `unexpected token "${forbidden}" in visible UI text`).not.toContain(forbidden);
    }

    // Must not contain raw ">=" operator or "without immediate reversal"
    expect(text).not.toContain('>=');
    expect(text.toLowerCase()).not.toContain('without immediate reversal');

    // Executive summary focuses on story milestones (~55–80 words, no repeated coverage boilerplate)
    const report = processFilings(loadDefaultFilings());
    const summary = buildExecutiveSummary(report);
    const summaryWords = summary.split(/\s+/).filter(Boolean).length;
    expect(summaryWords).toBeGreaterThanOrEqual(50);
    expect(summaryWords).toBeLessThanOrEqual(85);
    expect(summary).toContain('first reported profit');
    expect(summary).toContain('share allotment');
    expect(summary).not.toContain('incorporation filed');
  });

  it('generates meaningful business-story timeline headlines dynamically', () => {
    const report = processFilings(loadDefaultFilings());
    const years = report.derived.financialYears;
    const headlines = new Map(years.map((y) => [y.financialYear, buildYearHeadline(y, years)]));

    expect(headlines.get('2016-17')).toContain('₹18.40 lakh revenue');
    expect(headlines.get('2017-18')).toBe('The company earns its first reported profit');
    expect(headlines.get('2018-19')).toBe('₹45 lakh raised through share allotment');
    expect(headlines.get('2019-20')).toBe('Revenue falls 7.64% as the company returns to a loss');
    expect(headlines.get('2020-21')).toContain('accounts not supplied');
    expect(headlines.get('2021-22')).toBe('Revised accounts show a ₹29.80 lakh profit');
    expect(headlines.get('2022-23')).toBe('Revenue grows 54.52% to ₹6.38 crore');
    expect(headlines.get('2023-24')).toContain('flagged for review');
    expect(headlines.get('2024-25')).toBe('Revenue reaches ₹11.25 crore');
  });

  it('tracks active navigation section accurately for tall/short sections and page bottom', () => {
    const rects = [
      { id: 'overview', top: -1200 },
      { id: 'financials', top: -500 },
      { id: 'timeline', top: -80 },
      { id: 'data-quality', top: 150 },
      { id: 'filings', top: 820 },
    ];
    expect(computeActiveSectionId(rects, 174, false)).toBe('data-quality');
    expect(computeActiveSectionId(rects, 174, true)).toBe('filings');

    const topRects = [
      { id: 'overview', top: 64 },
      { id: 'financials', top: 520 },
    ];
    expect(computeActiveSectionId(topRects, 174, false)).toBe('overview');
  });

  it('computes exact revision comparison delta (S1166 vs S1171) and safe chart scaling', () => {
    const report = processFilings(loadDefaultFilings());
    const orig = report.normalized.records.find((r) => r.id === 'S1166')!;
    const rev = report.normalized.records.find((r) => r.id === 'S1171')!;
    const cmp = buildRevisionComparison(orig, rev);

    expect(cmp).not.toBeNull();
    expect(cmp?.revenueDeltaPaise).toBe(100_000_000n); // +₹10,00,000
    expect(cmp?.revenueDeltaPercent).toBe(2.48);
    expect(cmp?.profitDeltaPaise).toBe(-17_000_000n); // -₹1,70,000
    expect(cmp?.profitDeltaPercent).toBe(-5.4);
    expect(cmp?.marginDeltaPp).toBe(-0.6);

    const scale = pickChartScale(report.derived.financialYears);
    expect(scale.scale).toBe('crores');
    const latest = report.derived.financialYears.find((y) => y.financialYear === '2024-25')!;
    expect(paiseToChartNumber(latest.revenue!.paise, scale)).toBeCloseTo(11.246, 6);
  });

  it('renders cleanly across synthetic QA fixtures FX1, FX2, FX4, and FX5 (167-char company name)', () => {
    for (const fixture of [
      FX1_CONFLICT_AND_REVISIONS,
      FX2_ZERO_REV_OFF_YEAR_ANOMALY_UNKNOWN_UNIT,
      FX4_EQUIV_DUPE_UNMARKED_FY_MULTI_GAP,
      FX5_MALFORMED_INVALID_DATE_TIE_LONG_NAME,
    ]) {
      const report = processFilings(fixture);
      const html = renderToStaticMarkup(
        createElement(
          'div',
          null,
          createElement(OverviewSection, {
            report,
            onJumpToDataQuality: noop,
            onInspectFiling: noop,
          }),
          createElement(FinancialHighlights, { report, onInspectFiling: noop }),
          createElement(DataQualitySection, { report, onInspectFiling: noop }),
          createElement(SourceFilingExplorer, { report, onInspectRow: noop }),
        ),
      );
      const text = stripTags(html);
      expect(text).toContain(fixture.company);
      expect(text).not.toContain('NaN');
      expect(text).not.toContain('Infinity');
      expect(text).not.toContain('Tarangini');
    }

    // FX5 explorer rows retain quarantined invalid-date R103 & malformed R104
    const fx5Rows = buildExplorerRows(processFilings(FX5_MALFORMED_INVALID_DATE_TIE_LONG_NAME));
    expect(fx5Rows.some((r) => r.filingId === 'R103' && r.filterBucket === 'excluded')).toBe(true);
    expect(fx5Rows.some((r) => r.filingId === 'R104' && r.filterBucket === 'excluded')).toBe(true);
  });

  it('renders clean empty and invalid NoticeState views without leaking internal errors', () => {
    const emptyHtml = stripTags(
      renderToStaticMarkup(
        createElement(NoticeState, {
          kind: 'empty',
          title: 'No filings supplied',
          description: 'No filing records were found for this company yet.',
        }),
      ),
    );
    expect(emptyHtml).toContain('No filings supplied');

    const malformed = processFilings(null);
    const invalidHtml = stripTags(
      renderToStaticMarkup(
        createElement(NoticeState, {
          kind: 'error',
          title: 'Unable to read company filings',
          description: 'The supplied filing data does not match the expected structure.',
          detail: malformed.derived.dataQuality.findings[0]?.whatHappened,
        }),
      ),
    );
    expect(invalidHtml).toContain('Unable to read company filings');
    expect(invalidHtml).not.toContain('TypeError');
  });

  it('splits executive summary into two paragraphs with selective emphasis and deduplicates highlight notes', () => {
    const report = processFilings(loadDefaultFilings());
    const paragraphs = buildExecutiveSummaryParagraphs(report);

    expect(paragraphs.journey).toContain('first reported profit');
    const emphasized = paragraphs.currentAndLimitations.filter((s) => s.strong).map((s) => s.text);
    expect(emphasized).toEqual(['₹11.25 crore', '₹1.02 crore']);

    const highlightsHtml = renderToStaticMarkup(
      createElement(FinancialHighlights, { report, onInspectFiling: noop }),
    );
    const highlightsText = stripTags(highlightsHtml);

    // Profit margin card must not display monetary unit text
    expect(highlightsText).not.toContain('Reported in lakhs');
    expect(highlightsText).not.toContain('standardized to INR');

    // Shared unavailable comparison explanation appears ONCE instead of duplicated in both cards
    const occurrences =
      highlightsText.split('Growth comparison unavailable because the prior year is flagged for review.').length - 1;
    expect(occurrences).toBe(1);
    expect(highlightsText).toContain('Revenue and profit comparison');

    // Overview wraps individual FY labels with whitespace-nowrap
    const overviewHtml = renderToStaticMarkup(
      createElement(OverviewSection, {
        report,
        onJumpToDataQuality: noop,
        onInspectFiling: noop,
      }),
    );
    expect(overviewHtml).toContain('class="whitespace-nowrap">FY 2016-17</span>');
    expect(overviewHtml).toContain('class="whitespace-nowrap">FY 2024-25</span>');
    expect(overviewHtml).toContain('<strong class="font-semibold text-[#182C44] tabular-nums">₹11.25 crore</strong>');
    expect(overviewHtml).toContain('<strong class="font-semibold text-[#182C44] tabular-nums">₹1.02 crore</strong>');
  });
});
