import { cloneSourceValue } from '../data/loadFilings';
import {
  deriveFinancialYearFromIsoDate,
  parseFilingDate,
  parseFinancialYear,
} from '../processing/dates';
import { normalizeMonetaryAmount } from '../processing/money';
import type {
  DataQualityFinding,
  DateInputFormat,
  FinancialYearSource,
  MonetaryAmount,
  NormalizedFilingRecord,
  NormalizedPayload,
  OriginalRecordValues,
  QuarantinedRecord,
  SourceDataset,
  SourceFilingRecord,
} from '../types/filings';
import {
  accountsPayloadSchema,
  annualReturnPayloadSchema,
  baseFilingSchema,
  directorChangePayloadSchema,
  extractBestEffortString,
  formatZodIssues,
  incorporationPayloadSchema,
  loanPayloadSchema,
  rootEnvelopeSchema,
  shareAllotmentPayloadSchema,
} from '../validation/filingSchema';

export type DraftFinding = Omit<DataQualityFinding, 'id'>;

export interface NormalizationResult {
  source: SourceDataset;
  normalizedRecords: NormalizedFilingRecord[];
  quarantinedRecords: QuarantinedRecord[];
  findings: DraftFinding[];
}

const KNOWN_HEADER_KEYS = new Set(['id', 'form', 'filed', 'financial_year']);

function normalizeTextForComparison(value: string): string {
  return value.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Checks whether a filing note explicitly declares a revision while avoiding
 * negations such as "Not revised".
 */
export function isExplicitRevisionNote(note: string | null | undefined): boolean {
  if (!note) return false;
  const normalized = note.trim();
  if (!normalized) return false;
  if (/\bnot\s+revis(?:ed|ion)\b/i.test(normalized)) return false;
  return /\brevis(?:ed|ion)\b/i.test(normalized);
}

/**
 * Produces a canonical JSON string with sorted object keys for semantic comparisons.
 */
function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalStringify(v)}`).join(',')}}`;
}

function buildSemanticKey(
  id: string,
  form: string,
  filedDate: string,
  explicitFinancialYear: string | null,
  payload: NormalizedPayload,
): string {
  const formKey = normalizeTextForComparison(form);
  let payloadPart = '';

  switch (payload.kind) {
    case 'accounts': {
      const revKey = payload.revenue
        ? `paise:${payload.revenue.paise.toString()}`
        : `raw:${payload.rawUnit.toLowerCase()}`;
      const profKey = payload.profit
        ? `paise:${payload.profit.paise.toString()}`
        : `raw:${payload.rawUnit.toLowerCase()}`;
      const noteKey = payload.note ? normalizeTextForComparison(payload.note) : '';
      payloadPart = `accounts|${payload.unitValid}|${revKey}|${profKey}|${noteKey}`;
      break;
    }
    case 'annual_return':
      payloadPart = `annual_return|${payload.shareholders}`;
      break;
    case 'incorporation': {
      const directorsSorted = payload.directors.map(normalizeTextForComparison).sort();
      const capKey = payload.capital ? payload.capital.paise.toString() : 'null';
      payloadPart = `incorporation|${capKey}|${directorsSorted.join(',')}`;
      break;
    }
    case 'share_allotment': {
      const raisedKey = payload.raised ? payload.raised.paise.toString() : 'null';
      payloadPart = `share_allotment|${payload.shares}|${raisedKey}`;
      break;
    }
    case 'loan_registered':
    case 'loan_repaid': {
      const amtKey = payload.amount ? payload.amount.paise.toString() : 'null';
      payloadPart = `${payload.kind}|${payload.lenderNormalized}|${amtKey}`;
      break;
    }
    case 'director_joined':
    case 'director_left':
      payloadPart = `${payload.kind}|${payload.nameNormalized}`;
      break;
    case 'other':
      payloadPart = `other|${canonicalStringify(payload.fields)}`;
      break;
  }

  return `${id}|${formKey}|${filedDate}|${explicitFinancialYear ?? ''}|${payloadPart}`;
}

function recordSubPaisaIfNeeded(
  amount: MonetaryAmount | null,
  label: string,
  filingId: string,
  sourceIndex: number,
  financialYear: string | null,
  findings: DraftFinding[],
): void {
  if (!amount || !amount.hadSubPaisaPrecision) return;
  findings.push({
    category: 'sub_paisa_precision',
    status: 'auto_resolved',
    severity: 'low',
    relatedFilingIds: [filingId],
    relatedSourceIndices: [sourceIndex],
    relatedFinancialYear: financialYear,
    relatedFinancialYears: financialYear ? [financialYear] : [],
    whatHappened: `Filing ${filingId} contains a ${label} value (${amount.originalValue} ${amount.originalUnit}) with fractions smaller than one paisa (₹0.01).`,
    whyItMatters: 'Figures converted to INR are rounded to the nearest paisa for consistent totals.',
    howItWasHandled: `Rounded half-away-from-zero to ${amount.inrExact} INR while keeping the originally reported value (${amount.originalValue} ${amount.originalUnit}) available for inspection.`,
    requiresManualVerification: false,
  });
}

function extractBestEffortOriginalValues(rawItem: unknown): OriginalRecordValues | null {
  if (rawItem === null || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
    return null;
  }
  const obj = rawItem as Record<string, unknown>;
  const out: OriginalRecordValues = {
    filed: obj['filed'] ?? null,
    financialYear: obj['financial_year'] ?? null,
  };
  if (typeof obj['unit'] === 'string') out.unit = obj['unit'];
  if (typeof obj['revenue'] === 'number' && Number.isFinite(obj['revenue'])) {
    out.revenue = obj['revenue'];
  }
  if (typeof obj['profit'] === 'number' && Number.isFinite(obj['profit'])) {
    out.profit = obj['profit'];
  }
  if (typeof obj['note'] === 'string') out.note = obj['note'];
  if (typeof obj['shareholders'] === 'number' && Number.isFinite(obj['shareholders'])) {
    out.shareholders = obj['shareholders'];
  }
  return out;
}

function formatPreservedAccountsContext(original: OriginalRecordValues | null): string {
  if (!original) return '';
  const parts: string[] = [];
  if (original.revenue !== undefined) {
    parts.push(`revenue ${original.revenue}${original.unit ? ` ${original.unit}` : ''}`);
  }
  if (original.profit !== undefined) {
    parts.push(`profit ${original.profit}${original.unit ? ` ${original.unit}` : ''}`);
  }
  if (parts.length === 0) return '';
  return ` Original reported values preserved for inspection: ${parts.join(', ')}.`;
}

function collectOtherFields(record: Record<string, unknown>): Record<string, unknown> {
  const extra: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    if (!KNOWN_HEADER_KEYS.has(key)) {
      extra[key] = cloneSourceValue(value);
    }
  }
  return extra;
}

/**
 * Stage 1: Validate root envelope and every individual record independently,
 * preserve untouched source snapshots, normalize valid dates & exact INR amounts,
 * and quarantine malformed records so valid siblings continue processing.
 */
export function validateAndNormalizeInput(input: unknown): NormalizationResult {
  const findings: DraftFinding[] = [];

  const rootParsed = rootEnvelopeSchema.safeParse(input);
  if (!rootParsed.success) {
    const reason =
      input === null || input === undefined
        ? 'Input dataset is null or undefined.'
        : `Input does not match the expected filing bundle structure ({ company?, note?, filings: [] }): ${formatZodIssues(rootParsed.error)}`;

    findings.push({
      category: 'invalid_input',
      status: 'needs_review',
      severity: 'high',
      relatedFilingIds: [],
      relatedSourceIndices: [],
      relatedFinancialYear: null,
      relatedFinancialYears: [],
      whatHappened: reason,
      whyItMatters: 'No filing records can be extracted from a malformed top-level dataset.',
      howItWasHandled:
        'Returned an empty structured report without throwing an error so the UI can display a clear warning.',
      requiresManualVerification: true,
    });

    return {
      source: {
        company: null,
        note: null,
        inputStatus: 'invalid',
        totalRawCount: 0,
        records: [],
      },
      normalizedRecords: [],
      quarantinedRecords: [],
      findings,
    };
  }

  const company = rootParsed.data.company ?? null;
  const note = rootParsed.data.note ?? null;
  const rawFilings = rootParsed.data.filings;

  const sourceRecords: SourceFilingRecord[] = rawFilings.map((item, sourceIndex) => ({
    sourceIndex,
    raw: cloneSourceValue(item),
  }));

  if (rawFilings.length === 0) {
    findings.push({
      category: 'empty_dataset',
      status: 'unavailable_information',
      severity: 'info',
      relatedFilingIds: [],
      relatedSourceIndices: [],
      relatedFinancialYear: null,
      relatedFinancialYears: [],
      whatHappened: 'The filings array is empty (0 filing records supplied).',
      whyItMatters: 'No financial history, metrics, or events can be derived without filings.',
      howItWasHandled: 'Returned an empty continuous timeline and summary safely.',
      requiresManualVerification: false,
    });

    return {
      source: {
        company,
        note,
        inputStatus: 'empty',
        totalRawCount: 0,
        records: [],
      },
      normalizedRecords: [],
      quarantinedRecords: [],
      findings,
    };
  }

  const normalizedRecords: NormalizedFilingRecord[] = [];
  const quarantinedRecords: QuarantinedRecord[] = [];

  for (let sourceIndex = 0; sourceIndex < rawFilings.length; sourceIndex += 1) {
    const rawItem = rawFilings[sourceIndex];
    const bestId = extractBestEffortString(rawItem, 'id');
    const bestForm = extractBestEffortString(rawItem, 'form');
    const bestFyRaw = extractBestEffortString(rawItem, 'financial_year');
    const bestFyParsed = bestFyRaw ? parseFinancialYear(bestFyRaw) : null;
    const bestValidFy = bestFyParsed && bestFyParsed.valid ? bestFyParsed.normalized : null;
    const bestOriginalValues = extractBestEffortOriginalValues(rawItem);

    const baseParsed = baseFilingSchema.safeParse(rawItem);
    if (!baseParsed.success) {
      const reason = formatZodIssues(baseParsed.error);
      quarantinedRecords.push({
        sourceIndex,
        filingId: bestId,
        form: bestForm,
        financialYear: bestValidFy ?? bestFyRaw,
        originalValues: bestOriginalValues,
        reasons: [reason],
        issueCategory: 'malformed_record',
        raw: cloneSourceValue(rawItem),
      });
      findings.push({
        category: 'malformed_record',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: bestId ? [bestId] : [],
        relatedSourceIndices: [sourceIndex],
        relatedFinancialYear: bestValidFy,
        relatedFinancialYears: bestValidFy ? [bestValidFy] : [],
        whatHappened: `Source record at index ${sourceIndex}${bestId ? ` (${bestId})` : ''} failed schema validation: ${reason}${formatPreservedAccountsContext(bestOriginalValues)}`,
        whyItMatters: 'A malformed record cannot be safely normalized into financial metrics or the filing timeline.',
        howItWasHandled:
          'Record was preserved in source records and quarantined; all other valid records continued processing.',
        requiresManualVerification: true,
      });
      continue;
    }

    const { id, form, filed, financial_year: rawFy } = baseParsed.data;
    const rawObj = rawItem as Record<string, unknown>;

    // Strict date parsing (rejects invalid calendar dates without rollover)
    const parsedDate = parseFilingDate(filed);
    if (!parsedDate.valid) {
      const preservedNote = formatPreservedAccountsContext(bestOriginalValues);
      quarantinedRecords.push({
        sourceIndex,
        filingId: id,
        form,
        financialYear: bestValidFy ?? bestFyRaw,
        originalValues: bestOriginalValues,
        reasons: [parsedDate.reason],
        issueCategory: 'invalid_date',
        raw: cloneSourceValue(rawItem),
      });
      findings.push({
        category: 'invalid_date',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: [id],
        relatedSourceIndices: [sourceIndex],
        relatedFinancialYear: bestValidFy,
        relatedFinancialYears: bestValidFy ? [bestValidFy] : [],
        whatHappened: `Filing ${id} (${form}${bestValidFy ? `, FY ${bestValidFy}` : ''}) has an invalid filing date "${filed}": ${parsedDate.reason}${preservedNote}`,
        whyItMatters:
          'Invalid dates must not roll over into another month, and chronology or revision ordering cannot be trusted without a valid filing date.',
        howItWasHandled:
          `Rejected the date and excluded the record from trusted chronology and financial calculations while preserving original source values${bestValidFy ? ` and marking FY ${bestValidFy} distinctly from missing accounts` : ''}.`,
        requiresManualVerification: true,
      });
      continue;
    }

    const normalizedForm = normalizeTextForComparison(form);
    const requiresExplicitFy =
      normalizedForm === 'accounts' || normalizedForm === 'annual return';

    let explicitFinancialYear: string | null = null;
    if (rawFy !== undefined && rawFy !== null) {
      const parsedFy = parseFinancialYear(rawFy);
      if (!parsedFy.valid) {
        quarantinedRecords.push({
          sourceIndex,
          filingId: id,
          form,
          financialYear: rawFy,
          originalValues: bestOriginalValues,
          reasons: [parsedFy.reason],
          issueCategory: 'invalid_financial_year',
          raw: cloneSourceValue(rawItem),
        });
        findings.push({
          category: 'invalid_financial_year',
          status: 'needs_review',
          severity: 'high',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: null,
          relatedFinancialYears: [],
          whatHappened: `Filing ${id} (${form}) has an invalid financial_year "${rawFy}": ${parsedFy.reason}`,
          whyItMatters:
            'Accounts and annual returns depend on a valid April–March financial year label to align figures accurately.',
          howItWasHandled:
            'Quarantined the record instead of guessing a financial year from its filing date.',
          requiresManualVerification: true,
        });
        continue;
      }
      explicitFinancialYear = parsedFy.normalized;
    }

    if (requiresExplicitFy && !explicitFinancialYear) {
      const reason = `${form} filing is missing an explicit financial_year value.`;
      quarantinedRecords.push({
        sourceIndex,
        filingId: id,
        form,
        financialYear: null,
        originalValues: bestOriginalValues,
        reasons: [reason],
        issueCategory: 'invalid_financial_year',
        raw: cloneSourceValue(rawItem),
      });
      findings.push({
        category: 'invalid_financial_year',
        status: 'needs_review',
        severity: 'high',
        relatedFilingIds: [id],
        relatedSourceIndices: [sourceIndex],
        relatedFinancialYear: null,
        relatedFinancialYears: [],
        whatHappened: `Filing ${id} (${form}, filed ${parsedDate.iso}) has no explicit financial_year.`,
        whyItMatters:
          'Accounts and annual returns are often filed months after year-end, so inferring the financial year from the filing date risks misattributing figures.',
        howItWasHandled:
          'Quarantined the record without assigning a financial year from the filing date.',
        requiresManualVerification: true,
      });
      continue;
    }

    const timelineFinancialYear =
      explicitFinancialYear ?? deriveFinancialYearFromIsoDate(parsedDate.iso);
    const financialYearSource: FinancialYearSource = explicitFinancialYear
      ? 'explicit_field'
      : 'derived_from_filing_date';

    const originalValues: OriginalRecordValues = {
      filed: rawObj['filed'],
      financialYear: rawObj['financial_year'] ?? null,
    };

    let payload: NormalizedPayload;

    if (normalizedForm === 'accounts') {
      const accParsed = accountsPayloadSchema.safeParse(rawObj);
      if (!accParsed.success) {
        const reason = formatZodIssues(accParsed.error);
        quarantinedRecords.push({
          sourceIndex,
          filingId: id,
          form,
          financialYear: explicitFinancialYear,
          originalValues: bestOriginalValues,
          reasons: [reason],
          issueCategory: 'malformed_record',
          raw: cloneSourceValue(rawItem),
        });
        findings.push({
          category: 'malformed_record',
          status: 'needs_review',
          severity: 'high',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: explicitFinancialYear,
          relatedFinancialYears: explicitFinancialYear ? [explicitFinancialYear] : [],
          whatHappened: `Accounts filing ${id} for FY ${explicitFinancialYear} failed field validation: ${reason}${formatPreservedAccountsContext(bestOriginalValues)}`,
          whyItMatters: 'Incomplete or non-numeric Accounts figures cannot be used safely in financial metrics.',
          howItWasHandled: 'Quarantined the record and preserved its raw source data.',
          requiresManualVerification: true,
        });
        continue;
      }

      const { unit, revenue, profit, note: recordNote } = accParsed.data;
      originalValues.unit = unit;
      originalValues.revenue = revenue;
      originalValues.profit = profit;
      if (recordNote !== undefined && recordNote !== null) {
        originalValues.note = recordNote;
      }

      const revNorm = normalizeMonetaryAmount(revenue, unit);
      const profNorm = normalizeMonetaryAmount(profit, unit);

      const unitValid = revNorm.ok && profNorm.ok;
      if (!unitValid) {
        const reason = !revNorm.ok ? revNorm.reason : !profNorm.ok ? profNorm.reason : 'Unknown unit.';
        findings.push({
          category: 'unknown_monetary_unit',
          status: 'needs_review',
          severity: 'high',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: explicitFinancialYear,
          relatedFinancialYears: explicitFinancialYear ? [explicitFinancialYear] : [],
          whatHappened: `Accounts filing ${id} (FY ${explicitFinancialYear}) uses an unrecognized monetary unit "${unit}" (reported revenue: ${revenue}, profit: ${profit}). ${reason}`,
          whyItMatters:
            'Without a known unit multiplier, reported figures cannot be converted reliably into INR.',
          howItWasHandled:
            'Original values and unit are shown as originally reported and excluded from INR totals; the year is marked as having an unrecognized unit unless superseded by a valid revision.',
          requiresManualVerification: true,
        });
      }

      const normalizedRev = revNorm.ok ? revNorm.amount : null;
      const normalizedProf = profNorm.ok ? profNorm.amount : null;
      recordSubPaisaIfNeeded(normalizedRev, 'revenue', id, sourceIndex, explicitFinancialYear, findings);
      recordSubPaisaIfNeeded(normalizedProf, 'profit', id, sourceIndex, explicitFinancialYear, findings);

      payload = {
        kind: 'accounts',
        revenue: normalizedRev,
        profit: normalizedProf,
        unitValid,
        rawUnit: unit,
        note: recordNote ?? null,
        isExplicitRevision: isExplicitRevisionNote(recordNote),
      };
    } else if (normalizedForm === 'annual return') {
      const arParsed = annualReturnPayloadSchema.safeParse(rawObj);
      if (!arParsed.success) {
        const reason = formatZodIssues(arParsed.error);
        quarantinedRecords.push({
          sourceIndex,
          filingId: id,
          form,
          financialYear: explicitFinancialYear,
          originalValues: bestOriginalValues,
          reasons: [reason],
          issueCategory: 'malformed_record',
          raw: cloneSourceValue(rawItem),
        });
        findings.push({
          category: 'malformed_record',
          status: 'needs_review',
          severity: 'medium',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: explicitFinancialYear,
          relatedFinancialYears: explicitFinancialYear ? [explicitFinancialYear] : [],
          whatHappened: `Annual return filing ${id} failed validation: ${reason}`,
          whyItMatters: 'Shareholder count could not be read reliably.',
          howItWasHandled: 'Quarantined the record while preserving source data.',
          requiresManualVerification: true,
        });
        continue;
      }

      originalValues.shareholders = arParsed.data.shareholders;
      payload = {
        kind: 'annual_return',
        shareholders: arParsed.data.shareholders,
      };
    } else if (normalizedForm === 'incorporation') {
      const incParsed = incorporationPayloadSchema.safeParse(rawObj);
      if (!incParsed.success) {
        const reason = formatZodIssues(incParsed.error);
        quarantinedRecords.push({
          sourceIndex,
          filingId: id,
          form,
          financialYear: timelineFinancialYear,
          originalValues: bestOriginalValues,
          reasons: [reason],
          issueCategory: 'malformed_record',
          raw: cloneSourceValue(rawItem),
        });
        findings.push({
          category: 'malformed_record',
          status: 'needs_review',
          severity: 'medium',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: timelineFinancialYear,
          relatedFinancialYears: [timelineFinancialYear],
          whatHappened: `Incorporation filing ${id} failed validation: ${reason}`,
          whyItMatters: 'Initial directors or capital information could not be normalized.',
          howItWasHandled: 'Quarantined the record while preserving source data.',
          requiresManualVerification: true,
        });
        continue;
      }

      const capNorm = normalizeMonetaryAmount(incParsed.data.capital_inr, 'rupees');
      originalValues.directors = [...incParsed.data.directors];
      originalValues.capitalInr = incParsed.data.capital_inr;
      const capital = capNorm.ok ? capNorm.amount : null;
      recordSubPaisaIfNeeded(capital, 'capital_inr', id, sourceIndex, timelineFinancialYear, findings);

      payload = {
        kind: 'incorporation',
        directors: [...incParsed.data.directors],
        capital,
      };
    } else if (normalizedForm === 'share allotment') {
      const saParsed = shareAllotmentPayloadSchema.safeParse(rawObj);
      if (!saParsed.success) {
        const reason = formatZodIssues(saParsed.error);
        quarantinedRecords.push({
          sourceIndex,
          filingId: id,
          form,
          financialYear: timelineFinancialYear,
          originalValues: bestOriginalValues,
          reasons: [reason],
          issueCategory: 'malformed_record',
          raw: cloneSourceValue(rawItem),
        });
        findings.push({
          category: 'malformed_record',
          status: 'needs_review',
          severity: 'medium',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: timelineFinancialYear,
          relatedFinancialYears: [timelineFinancialYear],
          whatHappened: `Share allotment filing ${id} failed validation: ${reason}`,
          whyItMatters: 'Share count or amount raised could not be normalized.',
          howItWasHandled: 'Quarantined the record while preserving source data.',
          requiresManualVerification: true,
        });
        continue;
      }

      const raisedNorm = normalizeMonetaryAmount(saParsed.data.raised_inr, 'rupees');
      originalValues.shares = saParsed.data.shares;
      originalValues.raisedInr = saParsed.data.raised_inr;
      const raised = raisedNorm.ok ? raisedNorm.amount : null;
      recordSubPaisaIfNeeded(raised, 'raised_inr', id, sourceIndex, timelineFinancialYear, findings);

      payload = {
        kind: 'share_allotment',
        shares: saParsed.data.shares,
        raised,
      };
    } else if (normalizedForm === 'loan registered' || normalizedForm === 'loan repaid') {
      const loanParsed = loanPayloadSchema.safeParse(rawObj);
      if (!loanParsed.success) {
        const reason = formatZodIssues(loanParsed.error);
        quarantinedRecords.push({
          sourceIndex,
          filingId: id,
          form,
          financialYear: timelineFinancialYear,
          originalValues: bestOriginalValues,
          reasons: [reason],
          issueCategory: 'malformed_record',
          raw: cloneSourceValue(rawItem),
        });
        findings.push({
          category: 'malformed_record',
          status: 'needs_review',
          severity: 'medium',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: timelineFinancialYear,
          relatedFinancialYears: [timelineFinancialYear],
          whatHappened: `${form} filing ${id} failed validation: ${reason}`,
          whyItMatters: 'Loan lender or amount could not be normalized for chronology checks.',
          howItWasHandled: 'Quarantined the record while preserving source data.',
          requiresManualVerification: true,
        });
        continue;
      }

      const amtNorm = normalizeMonetaryAmount(loanParsed.data.amount_inr, 'rupees');
      originalValues.lender = loanParsed.data.lender;
      originalValues.amountInr = loanParsed.data.amount_inr;
      const amount = amtNorm.ok ? amtNorm.amount : null;
      recordSubPaisaIfNeeded(amount, 'amount_inr', id, sourceIndex, timelineFinancialYear, findings);

      payload = {
        kind: normalizedForm === 'loan registered' ? 'loan_registered' : 'loan_repaid',
        lender: loanParsed.data.lender,
        lenderNormalized: normalizeTextForComparison(loanParsed.data.lender),
        amount,
      };
    } else if (normalizedForm === 'director joined' || normalizedForm === 'director left') {
      const dirParsed = directorChangePayloadSchema.safeParse(rawObj);
      if (!dirParsed.success) {
        const reason = formatZodIssues(dirParsed.error);
        quarantinedRecords.push({
          sourceIndex,
          filingId: id,
          form,
          financialYear: timelineFinancialYear,
          originalValues: bestOriginalValues,
          reasons: [reason],
          issueCategory: 'malformed_record',
          raw: cloneSourceValue(rawItem),
        });
        findings.push({
          category: 'malformed_record',
          status: 'needs_review',
          severity: 'medium',
          relatedFilingIds: [id],
          relatedSourceIndices: [sourceIndex],
          relatedFinancialYear: timelineFinancialYear,
          relatedFinancialYears: [timelineFinancialYear],
          whatHappened: `${form} filing ${id} failed validation: ${reason}`,
          whyItMatters: 'Director name is missing or invalid.',
          howItWasHandled: 'Quarantined the record while preserving source data.',
          requiresManualVerification: true,
        });
        continue;
      }

      originalValues.name = dirParsed.data.name;
      payload = {
        kind: normalizedForm === 'director joined' ? 'director_joined' : 'director_left',
        name: dirParsed.data.name,
        nameNormalized: normalizeTextForComparison(dirParsed.data.name),
      };
    } else {
      const extra = collectOtherFields(rawObj);
      originalValues.extra = extra;
      payload = {
        kind: 'other',
        fields: extra,
      };
      findings.push({
        category: 'unrecognized_form_type',
        status: 'unavailable_information',
        severity: 'info',
        relatedFilingIds: [id],
        relatedSourceIndices: [sourceIndex],
        relatedFinancialYear: timelineFinancialYear,
        relatedFinancialYears: [timelineFinancialYear],
        whatHappened: `Filing ${id} uses unrecognized form type "${form}".`,
        whyItMatters: 'No specialized financial or event parser is defined for this form type.',
        howItWasHandled:
          'Retained the filing on the timeline using its filing date and original fields without altering data.',
        requiresManualVerification: false,
      });
    }

    // Track non-ISO DD/MM/YYYY date normalizations transparently
    if (parsedDate.originalFormat === 'DD/MM/YYYY') {
      findings.push({
        category: 'date_format_normalized',
        status: 'auto_resolved',
        severity: 'info',
        relatedFilingIds: [id],
        relatedSourceIndices: [sourceIndex],
        relatedFinancialYear: timelineFinancialYear,
        relatedFinancialYears: [timelineFinancialYear],
        whatHappened: `Filing ${id} (${form}) reported date "${filed}" in DD/MM/YYYY format.`,
        whyItMatters: 'Consistent ISO dates (YYYY-MM-DD) are required for reliable chronological sorting and duplicate matching.',
        howItWasHandled: `Normalized "${filed}" to "${parsedDate.iso}" while keeping the original string in source records.`,
        requiresManualVerification: false,
      });
    }

    const originalDateFormats: DateInputFormat[] = [parsedDate.originalFormat];
    const semanticKey = buildSemanticKey(id, form, parsedDate.iso, explicitFinancialYear, payload);

    normalizedRecords.push({
      recordKey: `rec-${id}-${sourceIndex}`,
      id,
      form,
      sourceIndices: [sourceIndex],
      filedDate: parsedDate.iso,
      originalDateFormats,
      explicitFinancialYear,
      timelineFinancialYear,
      financialYearSource,
      originalValues,
      mergedOriginalValues: [],
      payload,
      semanticKey,
      reconciliationStatus: 'active',
      supersededById: null,
      supersedesIds: [],
      statusReason: null,
    });
  }

  return {
    source: {
      company,
      note,
      inputStatus: 'ok',
      totalRawCount: rawFilings.length,
      records: sourceRecords,
    },
    normalizedRecords,
    quarantinedRecords,
    findings,
  };
}
