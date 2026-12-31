import { describe, expect, it } from 'vitest';
import { processFilings } from '../processing/processFilings';
import { makeBundle } from './fixtures';

describe('Financial anomalies, gaps, and edge cases', () => {
  it('handles missing years without interpolation and suppresses YoY growth across gaps', () => {
    const bundle = makeBundle([
      { id: 'A1', form: 'Accounts', filed: '2020-10-01', financial_year: '2019-20', unit: 'lakhs', revenue: 100, profit: 10 },
      { id: 'E1', form: 'Director joined', filed: '2020-11-15', financial_year: null, name: 'Asha Verma' },
      { id: 'A2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 150, profit: 15 },
    ]);

    const report = processFilings(bundle);
    const years = report.derived.financialYears;
    expect(years.map((y) => y.financialYear)).toEqual(['2019-20', '2020-21', '2021-22']);

    const gapYear = years[1]!;
    expect(gapYear.accountsStatus).toBe('missing');
    expect(gapYear.revenue).toBeNull();
    expect(gapYear.profit).toBeNull();
    expect(gapYear.events.map((e) => e.filingId)).toEqual(['E1']);

    const afterGap = years[2]!;
    expect(afterGap.yoyRevenue.percentChange).toBeNull();
    expect(afterGap.yoyRevenue.percentUnavailableReason).toBe('missing_previous_year');
    expect(afterGap.yoyProfit.percentChange).toBeNull();
    expect(afterGap.yoyProfit.percentUnavailableReason).toBe('missing_previous_year');
  });

  it('preserves negative profits as genuine losses and describes profit↔loss swings with absolute INR', () => {
    const bundle = makeBundle([
      { id: 'P1', form: 'Accounts', filed: '2018-10-01', financial_year: '2017-18', unit: 'rupees', revenue: 1000000, profit: -200000 },
      { id: 'P2', form: 'Accounts', filed: '2019-10-01', financial_year: '2018-19', unit: 'rupees', revenue: 1200000, profit: 300000 },
      { id: 'P3', form: 'Accounts', filed: '2020-10-01', financial_year: '2019-20', unit: 'rupees', revenue: 1100000, profit: -100000 },
      { id: 'P4', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'rupees', revenue: 1050000, profit: -50000 },
    ]);

    const report = processFilings(bundle);
    const [, y2, y3, y4] = report.derived.financialYears;

    expect(report.derived.summary.lossYears).toEqual(['2017-18', '2019-20', '2020-21']);
    expect(y2?.yoyProfit.percentChange).toBeNull();
    expect(y2?.yoyProfit.transitionType).toBe('loss_to_profit');
    expect(y2?.yoyProfit.absoluteChangeInrExact).toBe('+500000');
    expect(y2?.yoyProfit.description).toContain('loss');
    expect(y2?.yoyProfit.description).toContain('profit');

    expect(y3?.yoyProfit.percentChange).toBeNull();
    expect(y3?.yoyProfit.transitionType).toBe('profit_to_loss');
    expect(y3?.yoyProfit.absoluteChangeInrExact).toBe('-400000');

    expect(y4?.yoyProfit.percentChange).toBeNull();
    expect(y4?.yoyProfit.percentUnavailableReason).toBe('loss_to_loss');
    expect(y4?.yoyProfit.absoluteChangeInrExact).toBe('+50000');
  });

  it('handles zero revenue distinctly from missing data and suppresses undefined ratios', () => {
    const bundle = makeBundle([
      { id: 'Z1', form: 'Accounts', filed: '2020-10-01', financial_year: '2019-20', unit: 'rupees', revenue: 0, profit: -50000 },
      { id: 'Z2', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'rupees', revenue: 500000, profit: 50000 },
    ]);

    const report = processFilings(bundle);
    const [z1, z2] = report.derived.financialYears;

    expect(z1?.accountsStatus).toBe('reported');
    expect(z1?.revenue?.paise).toBe(0n);
    expect(z1?.profitMarginPercent).toBeNull();
    expect(z1?.profitMarginUnavailableReason).toBe('zero_revenue');

    expect(z2?.yoyRevenue.percentChange).toBeNull();
    expect(z2?.yoyRevenue.percentUnavailableReason).toBe('zero_baseline');
    expect(z2?.yoyRevenue.absoluteChangeInrExact).toBe('+500000');
  });

  it('flags unknown monetary units without dropping the filing or fabricating INR values', () => {
    const bundle = makeBundle([
      { id: 'U1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'thousands', revenue: 950, profit: 110 },
      { id: 'U2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 120, profit: 12 },
    ]);

    const report = processFilings(bundle);
    const [y1, y2] = report.derived.financialYears;

    expect(y1?.accountsStatus).toBe('invalid_unit');
    expect(y1?.revenue).toBeNull();
    expect(y1?.originalRevenue).toEqual({ value: 950, unit: 'thousands' });
    expect(y2?.yoyRevenue.percentChange).toBeNull();
    expect(y2?.yoyRevenue.percentUnavailableReason).toBe('invalid_unit_previous_year');

    const unitFinding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'unknown_monetary_unit',
    );
    expect(unitFinding?.status).toBe('needs_review');
    expect(unitFinding?.requiresManualVerification).toBe(true);
  });

  it('detects single-year suspicious order-of-magnitude outlier without altering unit or value', () => {
    const bundle = makeBundle([
      { id: 'S1', form: 'Accounts', filed: '2023-10-01', financial_year: '2022-23', unit: 'crores', revenue: 5, profit: 0.5 },
      { id: 'S2', form: 'Accounts', filed: '2024-10-01', financial_year: '2023-24', unit: 'lakhs', revenue: 6.2, profit: 0.6 },
      { id: 'S3', form: 'Accounts', filed: '2025-10-01', financial_year: '2024-25', unit: 'lakhs', revenue: 710, profit: 72 },
    ]);

    const report = processFilings(bundle);
    const [y1, y2, y3] = report.derived.financialYears;

    // Reported unit and values MUST NOT be altered
    expect(y2?.originalRevenue).toEqual({ value: 6.2, unit: 'lakhs' });
    expect(y2?.revenue?.inrExact).toBe('620000');
    expect(y2?.hasSuspiciousVariation).toBe(true);

    // YoY % suppressed entering and leaving the suspicious year
    expect(y2?.yoyRevenue.percentChange).toBeNull();
    expect(y2?.yoyRevenue.percentUnavailableReason).toBe('suspicious_current_year');
    expect(y3?.yoyRevenue.percentChange).toBeNull();
    expect(y3?.yoyRevenue.percentUnavailableReason).toBe('suspicious_previous_year');
    expect(y1?.hasSuspiciousVariation).toBe(false);

    const anomaly = report.derived.dataQuality.findings.find(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(anomaly?.relatedFinancialYear).toBe('2023-24');
    expect(anomaly?.relatedFilingIds).toEqual(['S1', 'S2', 'S3']);
    expect(anomaly?.requiresManualVerification).toBe(true);

    // Respects configurable threshold (raising threshold above 120x clears the flag)
    const relaxed = processFilings(bundle, { suspiciousRatioThreshold: 200 });
    expect(relaxed.derived.financialYears[1]?.hasSuspiciousVariation).toBe(false);
  });

  it('flags potential loan chronology conflicts by filing date without relying on IDs or assuming identity', () => {
    const bundle = makeBundle([
      { id: 'L100', form: 'Loan registered', filed: '2021-03-10', financial_year: null, lender: 'Metro Bank', amount_inr: 5000000 },
      { id: 'L999', form: 'Loan repaid', filed: '2020-08-01', financial_year: null, lender: ' metro  bank ', amount_inr: 5000000 },
    ]);

    const report = processFilings(bundle);
    expect(report.derived.loanChronologyConflicts).toHaveLength(1);
    const conflict = report.derived.loanChronologyConflicts[0]!;
    expect(conflict.repaidFilingId).toBe('L999');
    expect(conflict.registeredFilingId).toBe('L100');

    const finding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'loan_chronology_conflict',
    );
    expect(finding?.status).toBe('needs_review');
    expect(finding?.whyItMatters.toLowerCase()).toContain('no unique loan identifier');
    expect(finding?.whyItMatters.toLowerCase()).toContain('effective dates');
    expect(report.derived.timeline.map((t) => t.filingId)).toEqual(['L999', 'L100']);
  });

  it('does NOT flag same-day loan registration and repayment or chronologically ordered loans', () => {
    const bundle = makeBundle([
      { id: 'L1', form: 'Loan registered', filed: '2021-05-01', financial_year: null, lender: 'Alpha Bank', amount_inr: 1000000 },
      { id: 'L2', form: 'Loan repaid', filed: '2021-05-01', financial_year: null, lender: 'Alpha Bank', amount_inr: 1000000 },
      { id: 'L3', form: 'Loan registered', filed: '2021-06-01', financial_year: null, lender: 'Beta Bank', amount_inr: 2000000 },
      { id: 'L4', form: 'Loan repaid', filed: '2022-06-01', financial_year: null, lender: 'Beta Bank', amount_inr: 2000000 },
    ]);

    const report = processFilings(bundle);
    expect(report.derived.loanChronologyConflicts).toHaveLength(0);
  });

  it('reports incomplete annual-return coverage without making compliance claims', () => {
    const bundle = makeBundle([
      { id: 'A1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'lakhs', revenue: 50, profit: 5 },
      { id: 'AR1', form: 'Annual return', filed: '2021-11-01', financial_year: '2020-21', shareholders: 2 },
      { id: 'A2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 60, profit: 6 },
    ]);

    const report = processFilings(bundle);
    const arFinding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'incomplete_annual_return_coverage',
    );
    expect(arFinding?.status).toBe('unavailable_information');
    expect(arFinding?.relatedFinancialYears).toEqual(['2021-22']);
    expect(arFinding?.whyItMatters.toLowerCase()).toContain('does not establish non-filing');
  });

  it('detects a sudden large increase in the final reporting year without altering values', () => {
    const bundle = makeBundle([
      { id: 'F1', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 100, profit: 10 },
      { id: 'F2', form: 'Accounts', filed: '2023-10-01', financial_year: '2022-23', unit: 'lakhs', revenue: 110, profit: 12 },
      { id: 'F3', form: 'Accounts', filed: '2024-10-01', financial_year: '2023-24', unit: 'lakhs', revenue: 1500, profit: 150 },
    ]);

    const report = processFilings(bundle);
    const last = report.derived.financialYears[2]!;
    expect(last.hasSuspiciousVariation).toBe(true);
    expect(last.originalRevenue).toEqual({ value: 1500, unit: 'lakhs' });
    expect(last.revenue?.inrExact).toBe('150000000');
    expect(last.yoyRevenue.percentChange).toBeNull();
    expect(last.yoyRevenue.percentUnavailableReason).toBe('suspicious_current_year');

    const finding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(finding?.variationKind).toBe('sustained_shift');
    expect(finding?.severity).toBe('high');
    expect(finding?.relatedFinancialYear).toBe('2023-24');
    expect(finding?.whyItMatters.toLowerCase()).toContain('not a confirmed data error');
  });

  it('detects a sudden large decline without subsequent recovery', () => {
    const bundle = makeBundle([
      { id: 'D1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'lakhs', revenue: 500, profit: 50 },
      { id: 'D2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 480, profit: 45 },
      { id: 'D3', form: 'Accounts', filed: '2023-10-01', financial_year: '2022-23', unit: 'lakhs', revenue: 40, profit: 4 },
      { id: 'D4', form: 'Accounts', filed: '2024-10-01', financial_year: '2023-24', unit: 'lakhs', revenue: 42, profit: 4.5 },
    ]);

    const report = processFilings(bundle);
    const dropYear = report.derived.financialYears[2]!;
    const afterDrop = report.derived.financialYears[3]!;
    expect(dropYear.hasSuspiciousVariation).toBe(true);
    expect(dropYear.yoyRevenue.percentUnavailableReason).toBe('suspicious_current_year');
    expect(afterDrop.yoyRevenue.percentUnavailableReason).toBe('suspicious_previous_year');

    const finding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(finding?.variationKind).toBe('sustained_shift');
    expect(finding?.severity).toBe('high');
    expect(finding?.relatedFinancialYear).toBe('2022-23');
    expect(finding?.whyItMatters.toLowerCase()).toContain('not a confirmed data error');
  });

  it('detects an isolated upward spike followed by normalization', () => {
    const bundle = makeBundle([
      { id: 'SP1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'lakhs', revenue: 100, profit: 10 },
      { id: 'SP2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 1200, profit: 120 },
      { id: 'SP3', form: 'Accounts', filed: '2023-10-01', financial_year: '2022-23', unit: 'lakhs', revenue: 110, profit: 11 },
    ]);

    const report = processFilings(bundle);
    const [, mid, end] = report.derived.financialYears;
    expect(mid?.hasSuspiciousVariation).toBe(true);
    expect(mid?.originalRevenue).toEqual({ value: 1200, unit: 'lakhs' });
    expect(mid?.yoyRevenue.percentUnavailableReason).toBe('suspicious_current_year');
    expect(end?.yoyRevenue.percentUnavailableReason).toBe('suspicious_previous_year');

    const finding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(finding?.variationKind).toBe('isolated_outlier');
    expect(finding?.relatedFinancialYear).toBe('2021-22');
    expect(finding?.relatedFilingIds).toEqual(['SP1', 'SP2', 'SP3']);
  });

  it('classifies extreme multiples from a very small baseline distinctly without suppressing unaffected metrics', () => {
    // Case A: Small revenue baseline
    const revBundle = makeBundle([
      { id: 'SB1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'rupees', revenue: 5000, profit: 500 },
      { id: 'SB2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'rupees', revenue: 200000, profit: 20000 },
    ]);
    const revReport = processFilings(revBundle);
    const revFinding = revReport.derived.dataQuality.findings.find(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(revFinding?.variationKind).toBe('small_baseline_effect');
    expect(revFinding?.severity).toBe('medium');
    expect(revFinding?.whyItMatters.toLowerCase()).toContain('very small');
    expect(revFinding?.whyItMatters.toLowerCase()).toContain('not a confirmed data error');

    // Case B: Small profit-only baseline must NOT suppress normal revenue YoY growth
    const profitBundle = makeBundle([
      { id: 'PB1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'rupees', revenue: 5000000, profit: 5000 },
      { id: 'PB2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'rupees', revenue: 5500000, profit: 60000 },
    ]);
    const profitReport = processFilings(profitBundle);
    const y2 = profitReport.derived.financialYears[1]!;
    expect(y2.yoyRevenue.percentChange).toBe(10);
    expect(y2.yoyProfit.percentChange).toBeNull();
    expect(y2.yoyProfit.percentUnavailableReason).toBe('suspicious_current_year');
    const profitFinding = profitReport.derived.dataQuality.findings.find(
      (f) => f.category === 'suspicious_financial_variation',
    );
    expect(profitFinding?.variationKind).toBe('small_baseline_effect');
    expect(profitFinding?.severity).toBe('low');
  });

  it('flags potentially partial first reporting period generically without assuming operations start date', () => {
    // Mid-year incorporation (after April 1)
    const partial = makeBundle([
      { id: 'INC1', form: 'Incorporation', filed: '2020-08-15', financial_year: null, directors: ['A'], capital_inr: 100000 },
      { id: 'AC1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'lakhs', revenue: 20, profit: 2 },
      { id: 'AC2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 80, profit: 8 },
    ]);
    const partialReport = processFilings(partial);
    const [fy1, fy2] = partialReport.derived.financialYears;
    expect(fy1?.isPotentiallyPartialYear).toBe(true);
    expect(fy1?.partialYearFilingIds).toEqual(['INC1']);
    expect(fy2?.yoyRevenue.percentChange).toBe(300);
    expect(fy2?.yoyRevenue.isPotentiallyNonComparable).toBe(true);
    expect(fy2?.yoyRevenue.nonComparableReason).toBe('partial_previous_year_incorporation');
    expect(fy2?.yoyRevenue.nonComparableFilingIds).toEqual(['INC1']);
    const partialNote = partialReport.derived.processingNotes.find(
      (n) => n.category === 'partial_first_reporting_period',
    );
    expect(partialNote?.explanation.toLowerCase()).toContain('does not prove when commercial operations began');

    // Exact April 1 incorporation should NOT be flagged as partial
    const fullStart = makeBundle([
      { id: 'INC2', form: 'Incorporation', filed: '2020-04-01', financial_year: null, directors: ['A'], capital_inr: 100000 },
      { id: 'AC1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'lakhs', revenue: 20, profit: 2 },
      { id: 'AC2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 80, profit: 8 },
    ]);
    const fullReport = processFilings(fullStart);
    expect(fullReport.derived.financialYears[0]?.isPotentiallyPartialYear).toBe(false);
    expect(fullReport.derived.financialYears[1]?.yoyRevenue.isPotentiallyNonComparable).toBe(false);
  });

  it('distinguishes invalid-date Accounts from genuinely missing Accounts and preserves original values', () => {
    const bundle = makeBundle([
      { id: 'A1', form: 'Accounts', filed: '2020-10-01', financial_year: '2019-20', unit: 'lakhs', revenue: 100, profit: 10 },
      { id: 'A_BAD', form: 'Accounts', filed: '2021-02-30', financial_year: '2020-21', unit: 'lakhs', revenue: 120, profit: 15 },
      { id: 'A3', form: 'Accounts', filed: '2023-10-01', financial_year: '2022-23', unit: 'lakhs', revenue: 180, profit: 20 },
    ]);

    const report = processFilings(bundle);
    const byFy = new Map(report.derived.financialYears.map((y) => [y.financialYear, y]));

    // 2020-21 has an existing Accounts filing with invalid date -> invalid_record (NOT missing)
    const badYear = byFy.get('2020-21')!;
    expect(badYear.accountsStatus).toBe('invalid_record');
    expect(badYear.revenue).toBeNull();
    expect(badYear.profit).toBeNull();
    expect(badYear.excludedAccountsRecords).toHaveLength(1);
    expect(badYear.excludedAccountsRecords[0]?.filingId).toBe('A_BAD');
    expect(badYear.excludedAccountsRecords[0]?.originalRevenue).toEqual({ value: 120, unit: 'lakhs' });
    expect(badYear.excludedAccountsRecords[0]?.originalProfit).toEqual({ value: 15, unit: 'lakhs' });
    expect(badYear.traceability.selectedAccountsFilingId).toBeNull();
    expect(badYear.traceability.excludedAccountsFilingIds).toEqual(['A_BAD']);

    // 2021-22 is genuinely missing
    expect(byFy.get('2021-22')?.accountsStatus).toBe('missing');

    expect(report.derived.coverage.invalidAccountsYears).toEqual(['2020-21']);
    expect(report.derived.coverage.missingAccountsYears).toEqual(['2021-22']);
    expect(
      report.derived.dataQuality.findings.some(
        (f) => f.category === 'missing_accounts_year' && f.relatedFinancialYear === '2020-21',
      ),
    ).toBe(false);
    expect(
      report.derived.dataQuality.findings.some(
        (f) => f.category === 'invalid_date' && f.relatedFinancialYear === '2020-21',
      ),
    ).toBe(true);
  });

  it('emits an informational monetary standardization note only when Accounts use multiple units', () => {
    const mixed = makeBundle([
      { id: 'U1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'rupees', revenue: 1000000, profit: 100000 },
      { id: 'U2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 15, profit: 2 },
    ]);
    const mixedReport = processFilings(mixed);
    const unitNote = mixedReport.derived.processingNotes.find(
      (n) => n.category === 'monetary_unit_standardization',
    );
    expect(unitNote).toBeDefined();
    expect(unitNote?.details['unitsEncountered']).toEqual(['rupees', 'lakhs']);
    expect(
      mixedReport.derived.dataQuality.findings.some(
        (f) => f.category === 'unknown_monetary_unit',
      ),
    ).toBe(false);

    const single = makeBundle([
      { id: 'S1', form: 'Accounts', filed: '2021-10-01', financial_year: '2020-21', unit: 'lakhs', revenue: 10, profit: 1 },
      { id: 'S2', form: 'Accounts', filed: '2022-10-01', financial_year: '2021-22', unit: 'lakhs', revenue: 15, profit: 2 },
    ]);
    const singleReport = processFilings(single);
    expect(
      singleReport.derived.processingNotes.some(
        (n) => n.category === 'monetary_unit_standardization',
      ),
    ).toBe(false);
  });
});
