import { compareIsoDates, generateFinancialYearRange, parseFinancialYear } from './dates';
import { formatInrCompact } from './money';
import type {
  DataQualityFinding,
  MonetaryAmount,
  NormalizedFilingRecord,
  QuarantinedRecord,
  TimelineEntry,
} from '../types/filings';

/**
 * Computes the continuous April–March FY span covering all normalized records,
 * plus any quarantined Accounts / Annual return records that carry a valid explicit
 * financial_year (so invalid-date Accounts years appear as `invalid_record` rather than disappearing).
 */
export function buildCoverageYears(
  records: readonly NormalizedFilingRecord[],
  maxTimelineYears: number,
  quarantinedRecords: readonly QuarantinedRecord[] = [],
): { years: string[]; truncated: boolean } {
  const years: string[] = [];

  for (const rec of records) {
    if (rec.timelineFinancialYear) years.push(rec.timelineFinancialYear);
  }

  for (const q of quarantinedRecords) {
    const formLower = q.form?.trim().toLowerCase();
    if (formLower !== 'accounts' && formLower !== 'annual return') continue;
    if (!q.financialYear) continue;
    const parsed = parseFinancialYear(q.financialYear);
    if (parsed.valid) {
      years.push(parsed.normalized);
    }
  }

  years.sort((a, b) => a.localeCompare(b));

  const startFY = years[0];
  const endFY = years[years.length - 1];
  if (!startFY || !endFY) {
    return { years: [], truncated: false };
  }

  return generateFinancialYearRange(startFY, endFY, maxTimelineYears);
}

function summarizeRecord(rec: NormalizedFilingRecord): {
  summary: string;
  amount: MonetaryAmount | null;
} {
  switch (rec.payload.kind) {
    case 'incorporation': {
      const directorCount = rec.payload.directors.length;
      const capText = rec.payload.capital
        ? formatInrCompact(rec.payload.capital.paise)
        : 'N/A';
      return {
        summary: `Incorporation filed with ${directorCount} initial director${directorCount === 1 ? '' : 's'} (${rec.payload.directors.join(', ')}) and capital ${capText}.`,
        amount: rec.payload.capital,
      };
    }
    case 'accounts': {
      if (!rec.payload.unitValid || !rec.payload.revenue || !rec.payload.profit) {
        return {
          summary: `Accounts for FY ${rec.explicitFinancialYear} filed with unrecognized unit "${rec.payload.rawUnit}".`,
          amount: null,
        };
      }
      const profitWord =
        rec.payload.profit.paise < 0n
          ? `loss ${formatInrCompact(-rec.payload.profit.paise)}`
          : `profit ${formatInrCompact(rec.payload.profit.paise)}`;
      const revSuffix = rec.payload.isExplicitRevision
        ? ` [Revised${rec.payload.note ? `: ${rec.payload.note}` : ''}]`
        : '';
      const statusSuffix =
        rec.reconciliationStatus === 'superseded' && rec.supersededById
          ? ` (superseded by ${rec.supersededById})`
          : rec.reconciliationStatus === 'conflict'
            ? ' (conflict — review required)'
            : '';
      return {
        summary: `Accounts for FY ${rec.explicitFinancialYear}${revSuffix}: revenue ${formatInrCompact(rec.payload.revenue.paise)}, ${profitWord}${statusSuffix}.`,
        amount: rec.payload.revenue,
      };
    }
    case 'annual_return':
      return {
        summary: `Annual return for FY ${rec.explicitFinancialYear}: ${rec.payload.shareholders} shareholder${rec.payload.shareholders === 1 ? '' : 's'} reported.`,
        amount: null,
      };
    case 'share_allotment': {
      const raisedText = rec.payload.raised
        ? formatInrCompact(rec.payload.raised.paise)
        : 'N/A';
      return {
        summary: `Share allotment: ${rec.payload.shares.toLocaleString('en-IN')} shares allotted for ${raisedText}.`,
        amount: rec.payload.raised,
      };
    }
    case 'loan_registered': {
      const amtText = rec.payload.amount
        ? formatInrCompact(rec.payload.amount.paise)
        : 'N/A';
      return {
        summary: `Loan registered with ${rec.payload.lender} for ${amtText}.`,
        amount: rec.payload.amount,
      };
    }
    case 'loan_repaid': {
      const amtText = rec.payload.amount
        ? formatInrCompact(rec.payload.amount.paise)
        : 'N/A';
      return {
        summary: `Loan repaid filing for ${rec.payload.lender}, amount ${amtText}.`,
        amount: rec.payload.amount,
      };
    }
    case 'director_joined':
      return {
        summary: `Director joined filing: ${rec.payload.name}.`,
        amount: null,
      };
    case 'director_left':
      return {
        summary: `Director left filing: ${rec.payload.name}.`,
        amount: null,
      };
    case 'other':
      return {
        summary: `Other filing recorded (${rec.form}).`,
        amount: null,
      };
  }
}

/**
 * Builds the chronologically sorted timeline using ONLY normalized ISO filing dates
 * (never array order or filing ID order for chronology).
 */
export function buildTimeline(
  records: readonly NormalizedFilingRecord[],
  findings: readonly DataQualityFinding[],
): TimelineEntry[] {
  const reviewFilingIds = new Set<string>();
  for (const finding of findings) {
    if (finding.status === 'needs_review') {
      for (const id of finding.relatedFilingIds) {
        reviewFilingIds.add(id);
      }
    }
  }

  const sorted = [...records].sort((a, b) => {
    const dateCmp = compareIsoDates(a.filedDate, b.filedDate);
    if (dateCmp !== 0) return dateCmp;
    const formCmp = a.form.localeCompare(b.form);
    if (formCmp !== 0) return formCmp;
    const idCmp = a.id.localeCompare(b.id);
    if (idCmp !== 0) return idCmp;
    return a.semanticKey.localeCompare(b.semanticKey);
  });

  return sorted.map((rec) => {
    const { summary, amount } = summarizeRecord(rec);
    return {
      entryId: `tl-${rec.recordKey}`,
      recordKey: rec.recordKey,
      filingId: rec.id,
      form: rec.form,
      filedDate: rec.filedDate,
      dateIsFilingDateOnly: true,
      timelineFinancialYear: rec.timelineFinancialYear,
      financialYearSource: rec.financialYearSource,
      summary,
      reconciliationStatus: rec.reconciliationStatus,
      amount,
      sourceFilingIds: [rec.id],
      flaggedForReview: reviewFilingIds.has(rec.id),
    };
  });
}
