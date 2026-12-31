import { describe, expect, it } from 'vitest';
import {
  compareIsoDates,
  deriveFinancialYearFromIsoDate,
  diffIsoDays,
  generateFinancialYearRange,
  parseFilingDate,
  parseFinancialYear,
} from '../processing/dates';

describe('parseFilingDate', () => {
  it('accepts valid YYYY-MM-DD dates', () => {
    const result = parseFilingDate('2019-10-29');
    expect(result).toEqual({
      valid: true,
      iso: '2019-10-29',
      year: 2019,
      month: 10,
      day: 29,
      originalFormat: 'YYYY-MM-DD',
    });
  });

  it('accepts valid DD/MM/YYYY dates and normalizes to ISO', () => {
    const result = parseFilingDate('29/10/2019');
    expect(result).toEqual({
      valid: true,
      iso: '2019-10-29',
      year: 2019,
      month: 10,
      day: 29,
      originalFormat: 'DD/MM/YYYY',
    });
  });

  it('handles leap day correctly (2024 valid, 2023 and 1900 invalid)', () => {
    expect(parseFilingDate('29/02/2024').valid).toBe(true);
    expect(parseFilingDate('2024-02-29').valid).toBe(true);
    expect(parseFilingDate('2000-02-29').valid).toBe(true);

    expect(parseFilingDate('29/02/2023').valid).toBe(false);
    expect(parseFilingDate('2023-02-29').valid).toBe(false);
    expect(parseFilingDate('1900-02-29').valid).toBe(false);
  });

  it('rejects invalid calendar dates instead of rolling over', () => {
    const invalidDates = [
      '2021-02-30',
      '2021-02-31',
      '31/04/2022',
      '31/06/2022',
      '31/09/2022',
      '31/11/2022',
      '2021-13-01',
      '2021-00-10',
      '2021-01-00',
      '10/29/2019', // MM/DD/YYYY must be rejected
      '2019/10/29',
      '2019-1-5',
      '2021-10-29T00:00:00Z',
      '',
      'not-a-date',
    ];

    for (const bad of invalidDates) {
      expect(parseFilingDate(bad).valid, `expected "${bad}" to be rejected`).toBe(false);
    }
  });
});

describe('April–March financial year helpers', () => {
  it('maps Jan–Mar to previous start year and Apr–Dec to same start year', () => {
    expect(deriveFinancialYearFromIsoDate('2016-07-11')).toBe('2016-17');
    expect(deriveFinancialYearFromIsoDate('2019-02-15')).toBe('2018-19');
    expect(deriveFinancialYearFromIsoDate('2019-03-31')).toBe('2018-19');
    expect(deriveFinancialYearFromIsoDate('2019-04-01')).toBe('2019-20');
    expect(deriveFinancialYearFromIsoDate('2020-12-02')).toBe('2020-21');
    expect(deriveFinancialYearFromIsoDate('1999-12-31')).toBe('1999-00');
    expect(deriveFinancialYearFromIsoDate('2000-01-15')).toBe('1999-00');
  });

  it('validates consecutive FY strings only', () => {
    expect(parseFinancialYear('2021-22')).toEqual({
      valid: true,
      normalized: '2021-22',
      startYear: 2021,
    });
    expect(parseFinancialYear('2020-22').valid).toBe(false);
    expect(parseFinancialYear('2021-20').valid).toBe(false);
    expect(parseFinancialYear('FY2021-22').valid).toBe(false);
  });

  it('generates continuous ranges and enforces maxYears cap', () => {
    expect(generateFinancialYearRange('2019-20', '2022-23', 10)).toEqual({
      years: ['2019-20', '2020-21', '2021-22', '2022-23'],
      truncated: false,
    });
    const capped = generateFinancialYearRange('1900-01', '2100-01', 50);
    expect(capped.truncated).toBe(true);
    expect(capped.years).toHaveLength(50);
    expect(capped.years[0]).toBe('1900-01');
  });

  it('compares ISO dates and computes exact day differences', () => {
    expect(compareIsoDates('2019-06-30', '2020-01-20')).toBe(-1);
    expect(compareIsoDates('2020-01-20', '2020-01-20')).toBe(0);
    expect(diffIsoDays('2019-06-30', '2020-01-20')).toBe(204);
  });
});
