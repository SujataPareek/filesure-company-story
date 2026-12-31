import { describe, expect, it } from 'vitest';
import { cloneSourceValue, loadDefaultFilings } from '../data/loadFilings';
import { processFilings } from '../processing/processFilings';
import {
  FX1_CONFLICT_AND_REVISIONS,
  FX2_ZERO_REV_OFF_YEAR_ANOMALY_UNKNOWN_UNIT,
  FX3_SHUFFLED_GAP_EQUAL_LOANS,
  FX4_EQUIV_DUPE_UNMARKED_FY_MULTI_GAP,
  FX5_MALFORMED_INVALID_DATE_TIE_LONG_NAME,
} from './qaFixtures';

interface RawBundle {
  note?: string;
  company: string;
  filings: Record<string, unknown>[];
}

describe('Independent QA fixtures (FX1–FX5)', () => {
  it('FX1: preserves conflicting duplicate ID (K902) and picks latest 3-version revision by date despite smaller ID (K909)', () => {
    const report = processFilings(FX1_CONFLICT_AND_REVISIONS);
    expect(report.source.totalRawCount).toBe(6);

    const byFy = new Map(report.derived.financialYears.map((y) => [y.financialYear, y]));

    // FY 2019-20 (K902): conservatively withholds BOTH revenue and profit on a conflicting filing ID
    // (does not trust half of a conflicted record, and preserves both variants in normalized.records)
    const fy1 = byFy.get('2019-20')!;
    expect(fy1.accountsStatus).toBe('conflict');
    expect(fy1.revenue).toBeNull();
    expect(fy1.profit).toBeNull();
    expect(fy1.isPotentiallyPartialYear).toBe(true);
    const k902Variants = report.normalized.records.filter((r) => r.id === 'K902');
    expect(k902Variants).toHaveLength(2);
    expect(k902Variants.every((r) => r.reconciliationStatus === 'conflict')).toBe(true);
    expect(
      report.derived.dataQuality.findings.some(
        (f) => f.category === 'conflicting_filing_id' && f.relatedFilingIds.includes('K902'),
      ),
    ).toBe(true);

    // FY 2020-21: 3-version chain -> K909 (2021-12-18) wins over K919 (2021-11-05) & K903 (2021-10-12)
    const fy2 = byFy.get('2020-21')!;
    expect(fy2.accountsStatus).toBe('revised');
    expect(fy2.activeAccountsFilingId).toBe('K909');
    expect(fy2.supersededAccountsFilingIds).toEqual(['K903', 'K919']);
    expect(fy2.traceability.selectedAccountsFilingId).toBe('K909');
    expect(fy2.traceability.supersededAccountsFilingIds).toEqual(['K903', 'K919']);
    expect(fy2.revenue?.inrExact).toBe('12400000');
    expect(fy2.profit?.inrExact).toBe('1150000');
    expect(fy2.profitMarginPercent).toBe(9.27);
    expect(fy2.yoyRevenue.percentUnavailableReason).toBe('conflict_previous_year');

    // Approved rule: do NOT treat filing ID order inversion (K909 < K919) as a financial anomaly
    expect(
      report.derived.dataQuality.findings.some((f) =>
        f.whatHappened.toLowerCase().includes('id inversion'),
      ),
    ).toBe(false);
  });

  it('FX2: handles zero revenue, flags off-year 100x anomaly (FY 2018-19), and isolates unknown unit (D406)', () => {
    const report = processFilings(FX2_ZERO_REV_OFF_YEAR_ANOMALY_UNKNOWN_UNIT);
    expect(report.source.totalRawCount).toBe(6);

    const byFy = new Map(report.derived.financialYears.map((y) => [y.financialYear, y]));

    // FY 2016-17: zero revenue distinct from missing; margin withheld
    const fy1 = byFy.get('2016-17')!;
    expect(fy1.isPotentiallyPartialYear).toBe(true);
    expect(fy1.revenue?.inrExact).toBe('0');
    expect(fy1.profit?.inrExact).toBe('-250000');
    expect(fy1.profitMarginPercent).toBeNull();
    expect(fy1.profitMarginUnavailableReason).toBe('zero_revenue');

    // FY 2017-18: normal valid year; YoY withheld due to zero baseline
    const fy2 = byFy.get('2017-18')!;
    expect(fy2.revenue?.inrExact).toBe('42000000');
    expect(fy2.profit?.inrExact).toBe('4200000');
    expect(fy2.profitMarginPercent).toBe(10);
    expect(fy2.yoyRevenue.percentUnavailableReason).toBe('zero_baseline');

    // FY 2018-19 (D404): preserved as reported (lakhs) and flagged as isolated_outlier
    const fy3 = byFy.get('2018-19')!;
    expect(fy3.revenue?.inrExact).toBe('515000');
    expect(fy3.profit?.inrExact).toBe('52000');
    expect(fy3.originalRevenue).toEqual({ value: 5.15, unit: 'lakhs' });
    expect(fy3.profitMarginPercent).toBe(10.1);
    expect(fy3.hasSuspiciousVariation).toBe(true);
    expect(fy3.yoyRevenue.percentUnavailableReason).toBe('suspicious_current_year');

    // FY 2019-20 (D405): YoY withheld due to suspicious previous year
    const fy4 = byFy.get('2019-20')!;
    expect(fy4.revenue?.inrExact).toBe('64000000');
    expect(fy4.profit?.inrExact).toBe('6500000');
    expect(fy4.profitMarginPercent).toBe(10.16);
    expect(fy4.yoyRevenue.percentUnavailableReason).toBe('suspicious_previous_year');

    // FY 2020-21 (D406): unknown unit "unspecified" preserved verbatim and distinct from missing
    const fy5 = byFy.get('2020-21')!;
    expect(fy5.accountsStatus).toBe('invalid_unit');
    expect(fy5.revenue).toBeNull();
    expect(fy5.profit).toBeNull();
    expect(fy5.originalRevenue).toEqual({ value: 710.5, unit: 'unspecified' });
    expect(fy5.originalProfit).toEqual({ value: 72.1, unit: 'unspecified' });
    expect(report.derived.coverage.missingAccountsYears).toEqual([]);
    expect(report.derived.coverage.invalidAccountsYears).toEqual(['2020-21']);

    const anomaly = report.derived.dataQuality.findings.find(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(anomaly?.relatedFinancialYear).toBe('2018-19');
    expect(anomaly?.variationKind).toBe('isolated_outlier');
  });

  it('FX3: sorts shuffled records by filing date, keeps gap FY missing, and flags both equal-loan chronology conflicts', () => {
    const report = processFilings(FX3_SHUFFLED_GAP_EQUAL_LOANS);
    expect(report.source.totalRawCount).toBe(7);

    // Timeline strictly sorted by filed date, not array or ID order
    expect(report.derived.timeline.map((t) => t.filingId)).toEqual([
      'M501', // 2017-04-05
      'M510', // 2018-01-15
      'M502', // 2018-04-10
      'M503', // 2018-10-12
      'M505', // 2019-02-01
      'M508', // 2019-11-15
      'M509', // 2020-10-15
    ]);

    // Continuous FY coverage 2017-18..2019-20 with 2018-19 missing Accounts
    const byFy = new Map(report.derived.financialYears.map((y) => [y.financialYear, y]));
    expect(byFy.get('2017-18')?.revenue?.inrExact).toBe('20000000');
    expect(byFy.get('2017-18')?.profitMarginPercent).toBe(10);
    expect(byFy.get('2018-19')?.accountsStatus).toBe('missing');
    expect(byFy.get('2018-19')?.revenue).toBeNull();
    expect(byFy.get('2019-20')?.revenue?.inrExact).toBe('30000000');
    expect(byFy.get('2019-20')?.profit?.inrExact).toBe('-1500000');
    expect(byFy.get('2019-20')?.profitMarginPercent).toBe(-5);
    expect(byFy.get('2019-20')?.yoyRevenue.percentUnavailableReason).toBe('missing_previous_year');

    // Both repayments precede their corresponding registrations for Coastal Bank ₹50L
    expect(report.derived.loanChronologyConflicts).toHaveLength(2);
    expect(report.derived.loanChronologyConflicts).toMatchObject([
      {
        lender: 'Coastal Bank',
        repaidFilingId: 'M510',
        registeredFilingId: 'M502',
        daysDifference: 85,
      },
      {
        lender: 'Coastal Bank',
        repaidFilingId: 'M505',
        registeredFilingId: 'M508',
        daysDifference: 287,
      },
    ]);

    // Narrative must NOT claim debt-free or zero debt balance
    const fullText = report.derived.narrative.observations.map((o) => o.text).join(' ').toLowerCase();
    expect(fullText).not.toContain('debt-free');
    expect(fullText).not.toContain('no outstanding debt');
  });

  it('FX4: deduplicates equivalent-unit duplicate (V702), flags unmarked FY 2020-21 pair, and tracks 2 consecutive missing years', () => {
    const report = processFilings(FX4_EQUIV_DUPE_UNMARKED_FY_MULTI_GAP);
    expect(report.source.totalRawCount).toBe(6);
    expect(report.normalized.duplicateGroups).toHaveLength(1);
    expect(report.normalized.duplicateGroups[0]?.filingId).toBe('V702');

    // Approved rule: DD/MM/YYYY convention maps "01/10/2020" -> "2020-10-01" (matches ISO duplicate)
    const v702 = report.normalized.records.find((r) => r.id === 'V702')!;
    expect(v702.filedDate).toBe('2020-10-01');
    expect(v702.reconciliationStatus).toBe('active');
    expect(v702.originalDateFormats).toEqual(['DD/MM/YYYY', 'YYYY-MM-DD']);

    const byFy = new Map(report.derived.financialYears.map((y) => [y.financialYear, y]));
    expect(byFy.get('2019-20')?.isPotentiallyPartialYear).toBe(false); // 2019-04-01 exact start
    expect(byFy.get('2019-20')?.revenue?.inrExact).toBe('10000000');
    expect(byFy.get('2019-20')?.profitMarginPercent).toBe(5);

    // V703 & V706 lack explicit revision marker -> conflict, never summed or auto-selected
    expect(byFy.get('2020-21')?.accountsStatus).toBe('conflict');
    expect(byFy.get('2020-21')?.revenue).toBeNull();
    expect(
      report.derived.dataQuality.findings.some(
        (f) =>
          f.category === 'multiple_accounts_without_revision' &&
          f.relatedFinancialYear === '2020-21',
      ),
    ).toBe(true);

    // Two consecutive missing gap years
    expect(report.derived.coverage.missingAccountsYears).toEqual(['2021-22', '2022-23']);
    expect(byFy.get('2021-22')?.accountsStatus).toBe('missing');
    expect(byFy.get('2022-23')?.accountsStatus).toBe('missing');

    expect(byFy.get('2023-24')?.revenue?.inrExact).toBe('32000000');
    expect(byFy.get('2023-24')?.profitMarginPercent).toBe(10);
    expect(byFy.get('2023-24')?.yoyRevenue.percentUnavailableReason).toBe('missing_previous_year');
  });

  it('FX5: isolates invalid date (R103) and malformed types (R104) distinctly from missing years while keeping valid siblings and long name intact', () => {
    const report = processFilings(FX5_MALFORMED_INVALID_DATE_TIE_LONG_NAME);
    expect(report.source.totalRawCount).toBe(7);
    expect(report.source.company?.length).toBe(167); // Actual length (QA report rounded/miscounted as 164)

    const byFy = new Map(report.derived.financialYears.map((y) => [y.financialYear, y]));
    expect(byFy.get('2021-22')?.revenue?.inrExact).toBe('5000000');
    expect(byFy.get('2021-22')?.profitMarginPercent).toBe(10);

    // R103: invalid calendar date "2023-02-30" rejected (not rolled over to March 2)
    const fy22 = byFy.get('2022-23')!;
    expect(fy22.accountsStatus).toBe('invalid_record');
    expect(fy22.revenue).toBeNull();
    expect(fy22.excludedAccountsRecords[0]?.filingId).toBe('R103');
    expect(fy22.excludedAccountsRecords[0]?.originalRevenue).toEqual({ value: 75, unit: 'lakhs' });
    expect(fy22.excludedAccountsRecords[0]?.originalProfit).toEqual({ value: 7.5, unit: 'lakhs' });

    // R104: string revenue & null profit quarantined without coercing to 0 or string concat
    const fy23 = byFy.get('2023-24')!;
    expect(fy23.accountsStatus).toBe('invalid_record');
    expect(fy23.revenue).toBeNull();
    expect(fy23.profit).toBeNull();
    expect(fy23.excludedAccountsRecords[0]?.filingId).toBe('R104');
    const r104Raw = report.normalized.quarantinedRecords.find((q) => q.filingId === 'R104')?.raw as Record<string, unknown>;
    expect(r104Raw['revenue']).toBe('88.5');
    expect(r104Raw['profit']).toBeNull();

    // Neither invalid year is falsely listed as missing
    expect(report.derived.coverage.missingAccountsYears).toEqual([]);
    expect(report.derived.coverage.invalidAccountsYears).toEqual(['2022-23', '2023-24']);

    // R107 valid sibling processed accurately with negative profit margin
    const fy24 = byFy.get('2024-25')!;
    expect(fy24.revenue?.inrExact).toBe('11240000');
    expect(fy24.profit?.inrExact).toBe('-420000');
    expect(fy24.profitMarginPercent).toBe(-3.74);
    expect(fy24.yoyRevenue.percentUnavailableReason).toBe('invalid_record_previous_year');

    // Same-day director events R105/R106 both placed in FY 2023-24 (sorted by form name, not ID)
    expect(fy23.traceability.corporateEventFilingIds).toEqual(['R105', 'R106']);
    expect(fy23.events.map((e) => e.filingId)).toEqual(['R106', 'R105']);
  });
});

describe('Priority regression tests against modified filings.json copies', () => {
  it('T04: selects latest explicit revision even when its filing ID is lower than an earlier revision', () => {
    const copy = cloneSourceValue(loadDefaultFilings()) as RawBundle;
    copy.filings.push({
      id: 'S1169',
      form: 'Accounts',
      filed: '2023-01-10',
      financial_year: '2021-22',
      unit: 'lakhs',
      revenue: 420.0,
      profit: 30.0,
      note: 'Revised',
    });

    const report = processFilings(copy);
    const fy21 = report.derived.financialYears.find((y) => y.financialYear === '2021-22')!;
    expect(fy21.activeAccountsFilingId).toBe('S1169');
    expect(fy21.supersededAccountsFilingIds).toEqual(['S1166', 'S1171']);
    expect(fy21.revenue?.inrExact).toBe('42000000');
    expect(fy21.profit?.inrExact).toBe('3000000');
  });

  it('T11: complete array reversal of filings.json yields identical financials, timeline, and findings', () => {
    const original = loadDefaultFilings() as RawBundle;
    const reversed: RawBundle = {
      ...cloneSourceValue(original) as RawBundle,
      filings: [...original.filings].reverse(),
    };

    const baseReport = processFilings(original);
    const revReport = processFilings(reversed);

    expect(revReport.derived.financialYears.map((y) => ({
      fy: y.financialYear,
      status: y.accountsStatus,
      rev: y.revenue?.inrExact ?? null,
      prof: y.profit?.inrExact ?? null,
      yoyRev: y.yoyRevenue.percentChange,
      yoyProf: y.yoyProfit.percentChange,
      suspicious: y.hasSuspiciousVariation,
    }))).toEqual(
      baseReport.derived.financialYears.map((y) => ({
        fy: y.financialYear,
        status: y.accountsStatus,
        rev: y.revenue?.inrExact ?? null,
        prof: y.profit?.inrExact ?? null,
        yoyRev: y.yoyRevenue.percentChange,
        yoyProf: y.yoyProfit.percentChange,
        suspicious: y.hasSuspiciousVariation,
      })),
    );
    expect(revReport.derived.timeline.map((t) => `${t.filedDate}|${t.filingId}`)).toEqual(
      baseReport.derived.timeline.map((t) => `${t.filedDate}|${t.filingId}`),
    );
    expect(revReport.derived.dataQuality.findings.map((f) => `${f.id}:${f.category}:${f.relatedFinancialYear}`)).toEqual(
      baseReport.derived.dataQuality.findings.map((f) => `${f.id}:${f.category}:${f.relatedFinancialYear}`),
    );
  });

  it('T12: additional matching loan registration/repayment pair does not cancel S1190 conflict or infer zero debt', () => {
    const copy = cloneSourceValue(loadDefaultFilings()) as RawBundle;
    copy.filings.push(
      { id: 'S1280', form: 'Loan registered', filed: '2021-03-01', financial_year: null, lender: 'Sample Bank', amount_inr: 12000000 },
      { id: 'S1281', form: 'Loan repaid', filed: '2022-04-01', financial_year: null, lender: 'Sample Bank', amount_inr: 12000000 },
    );

    const report = processFilings(copy);
    const loanEvents = report.derived.timeline.filter(
      (e) => e.form === 'Loan registered' || e.form === 'Loan repaid',
    );
    expect(loanEvents).toHaveLength(4);
    expect(report.derived.loanChronologyConflicts).toHaveLength(1);
    expect(report.derived.loanChronologyConflicts[0]?.repaidFilingId).toBe('S1190');
    expect(report.derived.loanChronologyConflicts[0]?.registeredFilingId).toBe('S1102');

    const text = report.derived.narrative.observations.map((o) => o.text).join(' ').toLowerCase();
    expect(text).not.toContain('all loans repaid');
    expect(text).not.toContain('debt-free');
  });
});

describe('Task 4 — Detect hardcoded anomaly logic (relocated anomaly on filings.json copy)', () => {
  it('moves suspicious variation warning from FY 2023-24 to FY 2017-18 when S1239 is normalized and S1042 is scaled down 100x', () => {
    const original = loadDefaultFilings();
    const originalSnapshot = JSON.stringify(original);

    const mutated = cloneSourceValue(original) as RawBundle;
    for (const row of mutated.filings) {
      if (row['id'] === 'S1239') {
        row['revenue'] = 891.0;
        row['profit'] = 77.0;
      } else if (row['id'] === 'S1042') {
        row['revenue'] = 0.96;
        row['profit'] = 0.04;
      }
    }

    const report = processFilings(mutated);

    // Original dataset remains strictly untouched
    expect(JSON.stringify(original)).toBe(originalSnapshot);

    const byFy = new Map(report.derived.financialYears.map((y) => [y.financialYear, y]));

    // FY 2023-24 is no longer suspicious and preserves unit "lakhs"
    expect(byFy.get('2023-24')?.hasSuspiciousVariation).toBe(false);
    expect(byFy.get('2023-24')?.originalRevenue).toEqual({ value: 891.0, unit: 'lakhs' });
    expect(byFy.get('2023-24')?.revenue?.inrExact).toBe('89100000');

    // FY 2017-18 IS flagged while preserving unit "lakhs" verbatim (96,000 / 4,000 INR)
    expect(byFy.get('2017-18')?.hasSuspiciousVariation).toBe(true);
    expect(byFy.get('2017-18')?.originalRevenue).toEqual({ value: 0.96, unit: 'lakhs' });
    expect(byFy.get('2017-18')?.originalProfit).toEqual({ value: 0.04, unit: 'lakhs' });
    expect(byFy.get('2017-18')?.revenue?.inrExact).toBe('96000');
    expect(byFy.get('2017-18')?.profit?.inrExact).toBe('4000');

    const variationFindings = report.derived.dataQuality.findings.filter(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(variationFindings.some((f) => f.relatedFinancialYear === '2023-24')).toBe(false);
    expect(variationFindings.some((f) => f.relatedFinancialYear === '2017-18')).toBe(true);
  });
});
