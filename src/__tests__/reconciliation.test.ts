import { describe, expect, it } from 'vitest';
import { processFilings } from '../processing/processFilings';
import { makeBundle, seededShuffle } from './fixtures';

describe('Duplicate resolution and conflicting IDs', () => {
  it('deduplicates records with matching ID and normalized semantic content across date formats', () => {
    const bundle = makeBundle([
      {
        id: 'A1',
        form: 'Accounts',
        filed: '29/10/2019',
        financial_year: '2018-19',
        unit: 'lakhs',
        revenue: 200,
        profit: 20,
      },
      {
        id: 'A1',
        form: 'Accounts',
        filed: '2019-10-29',
        financial_year: '2018-19',
        unit: 'crores',
        revenue: 2,
        profit: 0.2,
      },
    ]);

    const report = processFilings(bundle);
    expect(report.source.totalRawCount).toBe(2);
    expect(report.normalized.activeRecords).toHaveLength(1);
    expect(report.normalized.duplicateGroups).toHaveLength(1);
    expect(report.normalized.conflictGroups).toHaveLength(0);

    const dupFinding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'duplicate_record',
    );
    expect(dupFinding?.status).toBe('auto_resolved');
    expect(dupFinding?.requiresManualVerification).toBe(false);
    expect(report.derived.financialYears[0]?.revenue?.inrExact).toBe('20000000');
  });

  it('preserves conflicting records when matching IDs have differing semantic content', () => {
    const bundle = makeBundle([
      {
        id: 'C1',
        form: 'Accounts',
        filed: '2020-10-20',
        financial_year: '2019-20',
        unit: 'lakhs',
        revenue: 100,
        profit: 10,
      },
      {
        id: 'C1',
        form: 'Accounts',
        filed: '2020-10-20',
        financial_year: '2019-20',
        unit: 'lakhs',
        revenue: 150,
        profit: 12,
      },
    ]);

    const report = processFilings(bundle);
    expect(report.normalized.conflictGroups).toHaveLength(1);
    expect(report.normalized.records.filter((r) => r.reconciliationStatus === 'conflict')).toHaveLength(2);
    expect(report.normalized.activeRecords).toHaveLength(0);

    const fy = report.derived.financialYears[0];
    expect(fy?.accountsStatus).toBe('conflict');
    expect(fy?.revenue).toBeNull();
    expect(fy?.profit).toBeNull();

    const conflictFinding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'conflicting_filing_id',
    );
    expect(conflictFinding?.status).toBe('needs_review');
    expect(conflictFinding?.severity).toBe('high');
    expect(conflictFinding?.requiresManualVerification).toBe(true);
  });

  it('does NOT deduplicate records that match semantically but have different filing IDs', () => {
    const bundle = makeBundle([
      {
        id: 'X1',
        form: 'Accounts',
        filed: '2020-10-20',
        financial_year: '2019-20',
        unit: 'lakhs',
        revenue: 100,
        profit: 10,
      },
      {
        id: 'X2',
        form: 'Accounts',
        filed: '2020-10-20',
        financial_year: '2019-20',
        unit: 'lakhs',
        revenue: 100,
        profit: 10,
      },
    ]);

    const report = processFilings(bundle);
    expect(report.normalized.duplicateGroups).toHaveLength(0);
    expect(report.derived.financialYears[0]?.accountsStatus).toBe('conflict');
    const finding = report.derived.dataQuality.findings.find(
      (f) => f.category === 'multiple_accounts_without_revision',
    );
    expect(finding?.requiresManualVerification).toBe(true);
  });
});

describe('Explicit revised Accounts resolution', () => {
  it('uses an explicitly revised Accounts filing and retains the superseded original for audit', () => {
    const bundle = makeBundle([
      {
        id: 'R1',
        form: 'Accounts',
        filed: '2022-10-27',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 400,
        profit: 30,
      },
      {
        id: 'R2',
        form: 'Accounts',
        filed: '2022-12-15',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 425,
        profit: 28,
        note: 'Revised',
      },
    ]);

    const report = processFilings(bundle);
    const fy = report.derived.financialYears[0];
    expect(fy?.accountsStatus).toBe('revised');
    expect(fy?.activeAccountsFilingId).toBe('R2');
    expect(fy?.supersededAccountsFilingIds).toEqual(['R1']);
    expect(fy?.revenue?.inrExact).toBe('42500000');
    expect(fy?.profit?.inrExact).toBe('2800000');
    expect(fy?.sourceFilingIds).toEqual(['R1', 'R2']);

    const orig = report.normalized.records.find((r) => r.id === 'R1');
    expect(orig?.reconciliationStatus).toBe('superseded');
    expect(orig?.supersededById).toBe('R2');
  });

  it('does NOT treat a second unrevised filing as a revision (even when filed later)', () => {
    const bundle = makeBundle([
      {
        id: 'M1',
        form: 'Accounts',
        filed: '2022-10-01',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 100,
        profit: 10,
      },
      {
        id: 'M2',
        form: 'Accounts',
        filed: '2022-12-01',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 120,
        profit: 15,
        note: 'Not revised, separate draft',
      },
    ]);

    const report = processFilings(bundle);
    const fy = report.derived.financialYears[0];
    expect(fy?.accountsStatus).toBe('conflict');
    expect(fy?.revenue).toBeNull();
    expect(
      report.derived.dataQuality.findings.some(
        (f) => f.category === 'multiple_accounts_without_revision',
      ),
    ).toBe(true);
  });

  it('flags ambiguous revision when unrevised filing is dated after the explicit revision', () => {
    const bundle = makeBundle([
      {
        id: 'AR1',
        form: 'Accounts',
        filed: '2022-10-01',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 100,
        profit: 10,
        note: 'Revised',
      },
      {
        id: 'AR2',
        form: 'Accounts',
        filed: '2022-12-01',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 130,
        profit: 12,
      },
    ]);

    const report = processFilings(bundle);
    expect(report.derived.financialYears[0]?.accountsStatus).toBe('conflict');
    expect(
      report.derived.dataQuality.findings.some((f) => f.category === 'ambiguous_revision'),
    ).toBe(true);
  });

  it('keeps the valid original if a revised filing has an invalid monetary unit', () => {
    const bundle = makeBundle([
      {
        id: 'U1',
        form: 'Accounts',
        filed: '2022-10-01',
        financial_year: '2021-22',
        unit: 'lakhs',
        revenue: 100,
        profit: 10,
      },
      {
        id: 'U2',
        form: 'Accounts',
        filed: '2022-12-01',
        financial_year: '2021-22',
        unit: 'millions',
        revenue: 12,
        profit: 1.5,
        note: 'Revised',
      },
    ]);

    const report = processFilings(bundle);
    const fy = report.derived.financialYears[0];
    expect(fy?.activeAccountsFilingId).toBe('U1');
    expect(fy?.revenue?.inrExact).toBe('10000000');
    expect(fy?.traceability.selectedAccountsFilingId).toBe('U1');
    expect(fy?.traceability.excludedAccountsFilingIds).toEqual(['U2']);
    expect(report.normalized.records.find((r) => r.id === 'U2')?.reconciliationStatus).toBe(
      'quarantined',
    );
    expect(
      report.derived.dataQuality.findings.some((f) => f.category === 'unknown_monetary_unit'),
    ).toBe(true);
  });

  it('produces identical reconciled results when input records are shuffled', () => {
    const filings = [
      { id: 'F1', form: 'Accounts', filed: '2020-10-10', financial_year: '2019-20', unit: 'lakhs', revenue: 100, profit: 10 },
      { id: 'F2', form: 'Accounts', filed: '2021-10-10', financial_year: '2020-21', unit: 'lakhs', revenue: 150, profit: 20 },
      { id: 'F3', form: 'Accounts', filed: '2021-12-10', financial_year: '2020-21', unit: 'lakhs', revenue: 160, profit: 22, note: 'Revised' },
      { id: 'F2', form: 'Accounts', filed: '10/10/2021', financial_year: '2020-21', unit: 'lakhs', revenue: 150, profit: 20 },
      { id: 'F4', form: 'Annual return', filed: '2021-11-15', financial_year: '2020-21', shareholders: 4 },
    ];

    const baseline = processFilings(makeBundle(filings));
    const shuffled = processFilings(makeBundle(seededShuffle(filings, 42)));

    expect(shuffled.derived.financialYears).toEqual(baseline.derived.financialYears);
    expect(shuffled.derived.timeline.map((t) => `${t.filedDate}:${t.filingId}:${t.reconciliationStatus}`)).toEqual(
      baseline.derived.timeline.map((t) => `${t.filedDate}:${t.filingId}:${t.reconciliationStatus}`),
    );
    expect(shuffled.derived.narrative).toEqual(baseline.derived.narrative);
  });
});
