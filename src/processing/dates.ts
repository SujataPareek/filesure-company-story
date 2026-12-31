import type { DateInputFormat } from '../types/filings';

export interface ParsedDateResult {
  valid: true;
  iso: string;
  year: number;
  month: number;
  day: number;
  originalFormat: DateInputFormat;
}

export interface InvalidDateResult {
  valid: false;
  reason: string;
}

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const DMY_DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})$/;
const FY_PATTERN = /^(\d{4})-(\d{2})$/;

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function getDaysInMonth(year: number, month: number): number {
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

function validateCalendarParts(
  year: number,
  month: number,
  day: number,
  raw: string,
): InvalidDateResult | null {
  if (year < 1000 || year > 9999) {
    return { valid: false, reason: `Year out of supported 4-digit range in "${raw}".` };
  }
  if (month < 1 || month > 12) {
    return { valid: false, reason: `Month ${month} is invalid in "${raw}".` };
  }
  const maxDay = getDaysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    return {
      valid: false,
      reason: `Day ${day} does not exist for ${year}-${String(month).padStart(2, '0')} in "${raw}".`,
    };
  }
  return null;
}

/**
 * Strictly parses only YYYY-MM-DD and DD/MM/YYYY calendar dates.
 * Rejects impossible dates (e.g., 2021-02-30, 29/02/2023, 31/04/2022)
 * without rolling them over into the next month.
 */
export function parseFilingDate(value: unknown): ParsedDateResult | InvalidDateResult {
  if (typeof value !== 'string') {
    return { valid: false, reason: 'Date must be a string in YYYY-MM-DD or DD/MM/YYYY format.' };
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return { valid: false, reason: 'Date string is empty.' };
  }

  const isoMatch = ISO_DATE_PATTERN.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const error = validateCalendarParts(year, month, day, trimmed);
    if (error) return error;
    return {
      valid: true,
      iso: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      year,
      month,
      day,
      originalFormat: 'YYYY-MM-DD',
    };
  }

  const dmyMatch = DMY_DATE_PATTERN.exec(trimmed);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const error = validateCalendarParts(year, month, day, trimmed);
    if (error) return error;
    return {
      valid: true,
      iso: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      year,
      month,
      day,
      originalFormat: 'DD/MM/YYYY',
    };
  }

  return {
    valid: false,
    reason: `Unsupported date format "${trimmed}". Expected YYYY-MM-DD or DD/MM/YYYY.`,
  };
}

/**
 * Computes Indian April–March financial year label (e.g., "2018-19") from a valid ISO date.
 * - Apr–Dec of year Y => "Y-(Y+1 mod 100)"
 * - Jan–Mar of year Y => "(Y-1)-(Y mod 100)"
 */
export function deriveFinancialYearFromIsoDate(isoDate: string): string {
  const parsed = parseFilingDate(isoDate);
  if (!parsed.valid) {
    throw new Error(`Cannot derive financial year from invalid ISO date: ${isoDate}`);
  }
  const startYear = parsed.month >= 4 ? parsed.year : parsed.year - 1;
  return formatFinancialYear(startYear);
}

export function formatFinancialYear(startYear: number): string {
  const endTwoDigits = (startYear + 1) % 100;
  return `${String(startYear).padStart(4, '0')}-${String(endTwoDigits).padStart(2, '0')}`;
}

/**
 * Strictly validates Indian financial year format "YYYY-YY" where end YY === (startYear + 1) % 100.
 */
export function parseFinancialYear(value: unknown): { valid: true; normalized: string; startYear: number } | { valid: false; reason: string } {
  if (typeof value !== 'string') {
    return { valid: false, reason: 'Financial year must be a string like "2021-22".' };
  }
  const trimmed = value.trim();
  const match = FY_PATTERN.exec(trimmed);
  if (!match) {
    return { valid: false, reason: `Invalid financial year format "${trimmed}". Expected "YYYY-YY".` };
  }
  const startYear = Number(match[1]);
  const endSuffix = Number(match[2]);
  const expectedSuffix = (startYear + 1) % 100;
  if (endSuffix !== expectedSuffix) {
    return {
      valid: false,
      reason: `Financial year "${trimmed}" is not a consecutive April–March year (expected end suffix "${String(expectedSuffix).padStart(2, '0')}").`,
    };
  }
  return {
    valid: true,
    normalized: formatFinancialYear(startYear),
    startYear,
  };
}

/**
 * Generates an inclusive continuous list of financial years from startFY to endFY.
 * Guards against extreme spans via `maxYears`.
 */
export function generateFinancialYearRange(
  startFY: string,
  endFY: string,
  maxYears: number,
): { years: string[]; truncated: boolean } {
  const start = parseFinancialYear(startFY);
  const end = parseFinancialYear(endFY);
  if (!start.valid || !end.valid || start.startYear > end.startYear) {
    return { years: [], truncated: false };
  }

  const totalSpan = end.startYear - start.startYear + 1;
  const truncated = totalSpan > maxYears;
  const count = truncated ? maxYears : totalSpan;

  const years: string[] = [];
  for (let i = 0; i < count; i += 1) {
    years.push(formatFinancialYear(start.startYear + i));
  }
  return { years, truncated };
}

/**
 * Compares two YYYY-MM-DD ISO dates strictly chronologically without Date/timezone issues.
 */
export function compareIsoDates(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * Returns exact whole-day difference (laterIso - earlierIso) using UTC midnight to avoid DST shifts.
 */
export function diffIsoDays(earlierIso: string, laterIso: string): number {
  const a = parseFilingDate(earlierIso);
  const b = parseFilingDate(laterIso);
  if (!a.valid || !b.valid) return 0;
  const msA = Date.UTC(a.year, a.month - 1, a.day);
  const msB = Date.UTC(b.year, b.month - 1, b.day);
  return Math.round((msB - msA) / 86_400_000);
}
