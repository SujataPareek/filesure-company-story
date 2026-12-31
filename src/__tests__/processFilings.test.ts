import { describe, expect, it } from 'vitest';
import { cloneSourceValue, loadDefaultFilings, parseFilingsJsonText } from '../data/loadFilings';
import { processFilings } from '../processing/processFilings';
import { makeBundle, seededShuffle } from './fixtures';

describe('processFilings — real filings.json end-to-end', () => {
  it('processes the original filings.json accurately without mutating source input', () => {
    const original = loadDefaultFilings();
    const beforeSnapshot = JSON.stringify(original);

    const report = processFilings(original);

    // Original input must remain completely unchanged
    expect(JSON.stringify(original)).toBe(beforeSnapshot);
    expect(report.source.totalRawCount).toBe(19);
    expect(report.source.inputStatus).toBe('ok');

    // Deduplication (S1081) and explicit revision (S1171 superseding S1166)
    expect(report.normalized.duplicateGroups).toHaveLength(1);
    expect(report.normalized.duplicateGroups[0]?.filingId).toBe('S1081');
    expect(report.normalized.revisionResolutions).toHaveLength(1);
    expect(report.normalized.revisionResolutions[0]?.activeFilingId).toBe('S1171');
    expect(report.normalized.revisionResolutions[0]?.supersededFilingIds).toEqual(['S1166']);

    // Continuous FY coverage 2016-17 through 2024-25 (9 years)
    const years = report.derived.financialYears;
    expect(report.derived.coverage.totalYears).toBe(9);
    expect(years.map((y) => y.financialYear)).toEqual([
      '2016-17',
      '2017-18',
      '2018-19',
      '2019-20',
      '2020-21',
      '2021-22',
      '2022-23',
      '2023-24',
      '2024-25',
    ]);

    const byFy = new Map(years.map((y) => [y.financialYear, y]));

    // Exact normalized INR values
    expect(byFy.get('2016-17')?.revenue?.inrExact).toBe('1840000');
    expect(byFy.get('2016-17')?.profit?.inrExact).toBe('-310000');
    expect(byFy.get('2016-17')?.profitDirection).toBe('loss');
    expect(byFy.get('2016-17')?.isPotentiallyPartialYear).toBe(true);
    expect(byFy.get('2016-17')?.partialYearFilingIds).toEqual(['S1001']);
    expect(byFy.get('2016-17')?.traceability.selectedAccountsFilingId).toBe('S1014');
    expect(byFy.get('2016-17')?.traceability.annualReturnFilingId).toBe('S1015');
    expect(byFy.get('2016-17')?.traceability.corporateEventFilingIds).toEqual(['S1001']);

    expect(byFy.get('2017-18')?.revenue?.inrExact).toBe('9640000');
    expect(byFy.get('2017-18')?.profit?.inrExact).toBe('410000');
    expect(byFy.get('2017-18')?.yoyRevenue.percentChange).toBe(423.91);
    expect(byFy.get('2017-18')?.yoyRevenue.isPotentiallyNonComparable).toBe(true);
    expect(byFy.get('2017-18')?.yoyRevenue.nonComparableReason).toBe('partial_previous_year_incorporation');
    expect(byFy.get('2017-18')?.yoyRevenue.nonComparableFilingIds).toEqual(['S1001']);
    expect(byFy.get('2017-18')?.yoyProfit.percentChange).toBeNull();
    expect(byFy.get('2017-18')?.yoyProfit.transitionType).toBe('loss_to_profit');
    expect(byFy.get('2017-18')?.yoyProfit.absoluteChangeInrExact).toBe('+720000');

    expect(byFy.get('2018-19')?.revenue?.inrExact).toBe('21470000');
    expect(byFy.get('2018-19')?.profit?.inrExact).toBe('1820000');

    expect(byFy.get('2019-20')?.revenue?.inrExact).toBe('19830000');
    expect(byFy.get('2019-20')?.profit?.inrExact).toBe('-2260000');
    expect(byFy.get('2019-20')?.yoyProfit.transitionType).toBe('profit_to_loss');
    expect(byFy.get('2019-20')?.yoyProfit.absoluteChangeInrExact).toBe('-4080000');
    // Separated traceability keeps Accounts calculation source distinct from loan events
    expect(byFy.get('2019-20')?.traceability.selectedAccountsFilingId).toBe('S1129');
    expect(byFy.get('2019-20')?.traceability.corporateEventFilingIds).toEqual(['S1102', 'S1190']);

    // Missing FY 2020-21 with director events grouped by filing date (same-date tie-break: form name, not ID order)
    expect(byFy.get('2020-21')?.accountsStatus).toBe('missing');
    expect(byFy.get('2020-21')?.revenue).toBeNull();
    expect(byFy.get('2020-21')?.profit).toBeNull();
    expect(byFy.get('2020-21')?.events.map((e) => e.filingId)).toEqual(['S1131', 'S1130']);

    // Revised FY 2021-22 with YoY withheld due to missing FY 2020-21 and explicit revision traceability
    expect(byFy.get('2021-22')?.accountsStatus).toBe('revised');
    expect(byFy.get('2021-22')?.activeAccountsFilingId).toBe('S1171');
    expect(byFy.get('2021-22')?.supersededAccountsFilingIds).toEqual(['S1166']);
    expect(byFy.get('2021-22')?.traceability.selectedAccountsFilingId).toBe('S1171');
    expect(byFy.get('2021-22')?.traceability.supersededAccountsFilingIds).toEqual(['S1166']);
    expect(byFy.get('2021-22')?.traceability.corporateEventFilingIds).toEqual([]);
    expect(byFy.get('2021-22')?.revenue?.inrExact).toBe('41290000');
    expect(byFy.get('2021-22')?.profit?.inrExact).toBe('2980000');
    expect(byFy.get('2021-22')?.yoyRevenue.percentUnavailableReason).toBe('missing_previous_year');

    // Informational processing notes (separate from data-quality warnings)
    const noteCategories = report.derived.processingNotes.map((n) => n.category);
    expect(noteCategories).toContain('monetary_unit_standardization');
    expect(noteCategories).toContain('partial_first_reporting_period');
    expect(report.derived.dataQuality.summary.total).toBe(7);

    expect(byFy.get('2022-23')?.revenue?.inrExact).toBe('63800000');
    expect(byFy.get('2022-23')?.profit?.inrExact).toBe('5400000');
    expect(byFy.get('2022-23')?.shareholders).toBe(5);

    // Suspicious FY 2023-24 preserved unchanged with YoY suppressed entering & leaving
    expect(byFy.get('2023-24')?.revenue?.inrExact).toBe('891000');
    expect(byFy.get('2023-24')?.originalRevenue).toEqual({ value: 8.91, unit: 'lakhs' });
    expect(byFy.get('2023-24')?.hasSuspiciousVariation).toBe(true);
    expect(byFy.get('2023-24')?.yoyRevenue.percentUnavailableReason).toBe('suspicious_current_year');
    expect(byFy.get('2024-25')?.revenue?.inrExact).toBe('112460000');
    expect(byFy.get('2024-25')?.yoyRevenue.percentUnavailableReason).toBe('suspicious_previous_year');

    // Loan chronology conflict: S1190 (2019-06-30) precedes S1102 (2020-01-20)
    expect(report.derived.loanChronologyConflicts).toHaveLength(1);
    expect(report.derived.loanChronologyConflicts[0]?.repaidFilingId).toBe('S1190');
    expect(report.derived.loanChronologyConflicts[0]?.registeredFilingId).toBe('S1102');
    expect(report.derived.loanChronologyConflicts[0]?.daysDifference).toBe(204);

    // Incomplete annual-return coverage (6 missing years)
    expect(report.derived.coverage.missingAnnualReturnYears).toEqual([
      '2018-19',
      '2019-20',
      '2020-21',
      '2021-22',
      '2023-24',
      '2024-25',
    ]);

    // Chronological timeline strictly ordered by ISO filing date
    const dates = report.derived.timeline.map((t) => t.filedDate);
    expect(dates).toEqual([...dates].sort());

    // Every narrative observation stays free of prohibited causal/compliance claims
    const fullNarrative = report.derived.narrative.observations.map((o) => o.text).join(' ').toLowerCase();
    expect(fullNarrative).not.toContain('covid');
    expect(fullNarrative).not.toContain('fraud');
    expect(fullNarrative).not.toContain('bankrupt');
  });

  it('produces identical metrics, timeline order, and findings across multiple shuffled orders of filings.json', () => {
    const raw = loadDefaultFilings() as { company: string; note: string; filings: unknown[] };
    const baseline = processFilings(raw);

    for (const seed of [1, 7, 99, 2025]) {
      const shuffled = {
        ...cloneSourceValue(raw) as object,
        filings: seededShuffle(raw.filings, seed),
      };
      const result = processFilings(shuffled);

      expect(result.derived.financialYears.map((y) => ({
        fy: y.financialYear,
        status: y.accountsStatus,
        rev: y.revenue?.inrExact ?? null,
        prof: y.profit?.inrExact ?? null,
        yoyRevPct: y.yoyRevenue.percentChange,
        yoyProfPct: y.yoyProfit.percentChange,
        suspicious: y.hasSuspiciousVariation,
        ids: y.sourceFilingIds,
      }))).toEqual(
        baseline.derived.financialYears.map((y) => ({
          fy: y.financialYear,
          status: y.accountsStatus,
          rev: y.revenue?.inrExact ?? null,
          prof: y.profit?.inrExact ?? null,
          yoyRevPct: y.yoyRevenue.percentChange,
          yoyProfPct: y.yoyProfit.percentChange,
          suspicious: y.hasSuspiciousVariation,
          ids: y.sourceFilingIds,
        })),
      );

      expect(result.derived.timeline.map((t) => `${t.filedDate}|${t.filingId}|${t.reconciliationStatus}`)).toEqual(
        baseline.derived.timeline.map((t) => `${t.filedDate}|${t.filingId}|${t.reconciliationStatus}`),
      );

      expect(
        result.derived.dataQuality.findings.map((f) => ({
          id: f.id,
          category: f.category,
          status: f.status,
          severity: f.severity,
          fy: f.relatedFinancialYear,
          ids: f.relatedFilingIds,
        })),
      ).toEqual(
        baseline.derived.dataQuality.findings.map((f) => ({
          id: f.id,
          category: f.category,
          status: f.status,
          severity: f.severity,
          fy: f.relatedFinancialYear,
          ids: f.relatedFilingIds,
        })),
      );

      expect(result.derived.narrative).toEqual(baseline.derived.narrative);
    }
  });
});

describe('Empty, malformed, partial-failure, and very long inputs', () => {
  it('handles empty filings array gracefully', () => {
    const report = processFilings({ company: 'Empty Co', filings: [] });
    expect(report.source.inputStatus).toBe('empty');
    expect(report.derived.financialYears).toHaveLength(0);
    expect(report.derived.timeline).toHaveLength(0);
    expect(report.derived.dataQuality.findings[0]?.category).toBe('empty_dataset');
  });

  it('handles null, primitives, and malformed root envelopes gracefully', () => {
    for (const bad of [null, undefined, 42, 'oops', {}, { filings: 'not-array' }]) {
      const report = processFilings(bad);
      expect(report.source.inputStatus).toBe('invalid');
      expect(report.derived.financialYears).toHaveLength(0);
      expect(report.derived.dataQuality.findings[0]?.category).toBe('invalid_input');
    }
  });

  it('isolates malformed records and invalid dates so valid siblings still process', () => {
    const bundle = makeBundle([
      null,
      { id: 'BAD_DATE', form: 'Accounts', filed: '2021-02-30', financial_year: '2019-20', unit: 'lakhs', revenue: 10, profit: 1 },
      { id: 'BAD_FIELDS', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'lakhs', revenue: 'oops', profit: 5 },
      { id: 'GOOD1', form: 'Accounts', filed: '2022-10-15', financial_year: '2021-22', unit: 'lakhs', revenue: 50, profit: 6 },
      { id: 'UNKNOWN_FORM', form: 'Address change', filed: '2022-11-01', financial_year: null, city: 'Pune' },
    ]);

    const report = processFilings(bundle);
    expect(report.source.totalRawCount).toBe(5);
    expect(report.normalized.quarantinedRecords).toHaveLength(3);
    expect(report.derived.financialYears.map((y) => y.financialYear)).toEqual([
      '2019-20',
      '2020-21',
      '2021-22',
      '2022-23',
    ]);
    expect(report.derived.financialYears[0]?.accountsStatus).toBe('invalid_record');
    expect(report.derived.financialYears[0]?.excludedAccountsRecords[0]?.originalRevenue).toEqual({
      value: 10,
      unit: 'lakhs',
    });
    expect(report.derived.financialYears[1]?.accountsStatus).toBe('invalid_record');
    expect(report.derived.financialYears[1]?.excludedAccountsRecords[0]?.originalProfit).toEqual({
      value: 5,
      unit: 'lakhs',
    });
    expect(report.derived.financialYears[2]?.revenue?.inrExact).toBe('5000000');
    expect(report.derived.financialYears[3]?.accountsStatus).toBe('missing');
    expect(report.derived.financialYears[3]?.events.map((e) => e.filingId)).toEqual(['UNKNOWN_FORM']);

    const categories = report.derived.dataQuality.findings.map((f) => f.category);
    expect(categories).toContain('invalid_date');
    expect(categories).toContain('malformed_record');
    expect(categories).toContain('unrecognized_form_type');
  });

  it('handles JSON text parsing failures safely', () => {
    expect(parseFilingsJsonText('').ok).toBe(false);
    expect(parseFilingsJsonText('{ invalid json').ok).toBe(false);
    expect(parseFilingsJsonText('{"filings": []}').ok).toBe(true);
  });

  it('handles very long inputs (1,000+ filings) cleanly and caps extreme FY spans', () => {
    const manyFilings: unknown[] = [];
    for (let i = 0; i < 1000; i += 1) {
      const year = 2000 + (i % 25);
      const month = String((i % 12) + 1).padStart(2, '0');
      const day = String((i % 28) + 1).padStart(2, '0');
      manyFilings.push({
        id: `EV-${i}`,
        form: 'Director joined',
        filed: `${year}-${month}-${day}`,
        financial_year: null,
        name: `Director ${i}`,
      });
    }
    const longReport = processFilings(makeBundle(manyFilings, 'Long Scale Co'));
    expect(longReport.source.totalRawCount).toBe(1000);
    expect(longReport.normalized.activeRecords).toHaveLength(1000);
    expect(longReport.derived.timeline).toHaveLength(1000);

    // Extreme year span safeguard
    const extreme = makeBundle([
      { id: 'EARLY', form: 'Director joined', filed: '1000-05-01', financial_year: null, name: 'A' },
      { id: 'LATE', form: 'Director left', filed: '3000-05-01', financial_year: null, name: 'A' },
    ]);
    const cappedReport = processFilings(extreme, { maxTimelineYears: 50 });
    expect(cappedReport.derived.coverage.timelineTruncated).toBe(true);
    expect(cappedReport.derived.financialYears).toHaveLength(50);
    expect(
      cappedReport.derived.dataQuality.findings.some((f) => f.category === 'timeline_cap_exceeded'),
    ).toBe(true);
  });
});
