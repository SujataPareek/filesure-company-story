import type { ProcessingConfig } from '../processing/config';

export type KnownFormType =
  | 'Incorporation'
  | 'Accounts'
  | 'Annual return'
  | 'Share allotment'
  | 'Loan registered'
  | 'Loan repaid'
  | 'Director joined'
  | 'Director left';

export type CanonicalMonetaryUnit = 'rupees' | 'lakhs' | 'crores';

export type DateInputFormat = 'YYYY-MM-DD' | 'DD/MM/YYYY';

export type FinancialYearSource = 'explicit_field' | 'derived_from_filing_date' | 'unavailable';

export type ReconciliationStatus = 'active' | 'superseded' | 'conflict' | 'quarantined';

export type InputStatus = 'ok' | 'empty' | 'invalid';

/**
 * Exact monetary representation anchored to integer BigInt paise (1 INR = 100 paise).
 * All financial arithmetic uses `paise`; `inrNumber` exists purely for charting libraries.
 */
export interface MonetaryAmount {
  originalValue: number;
  originalUnit: string;
  canonicalUnit: CanonicalMonetaryUnit;
  normalizedUnit: 'INR';
  /** Exact integer amount in paise (100 paise = 1 INR). Immune to floating-point drift. */
  paise: bigint;
  /** Exact lossless decimal string in INR (e.g., "63800000" or "63800000.50"). */
  inrExact: string;
  /** Numeric INR mirror for Recharts plotting only. Do not use for financial math. */
  inrNumber: number;
  /** True only if the source value had fractional digits finer than 1 paisa (0.01 INR). */
  hadSubPaisaPrecision: boolean;
}

/* -------------------------------------------------------------------------- */
/* Representation 1: Original Source Records                                  */
/* -------------------------------------------------------------------------- */

export interface SourceFilingRecord {
  sourceIndex: number;
  raw: unknown;
}

export interface SourceDataset {
  company: string | null;
  note: string | null;
  inputStatus: InputStatus;
  totalRawCount: number;
  records: SourceFilingRecord[];
}

/* -------------------------------------------------------------------------- */
/* Representation 2: Normalized and Reconciled Records                        */
/* -------------------------------------------------------------------------- */

export interface OriginalRecordValues {
  filed: unknown;
  financialYear: unknown;
  unit?: string;
  revenue?: number;
  profit?: number;
  note?: string;
  shareholders?: number;
  directors?: string[];
  capitalInr?: number;
  shares?: number;
  raisedInr?: number;
  lender?: string;
  amountInr?: number;
  name?: string;
  extra?: Record<string, unknown>;
}

export type NormalizedPayload =
  | {
      kind: 'incorporation';
      directors: string[];
      capital: MonetaryAmount | null;
    }
  | {
      kind: 'accounts';
      revenue: MonetaryAmount | null;
      profit: MonetaryAmount | null;
      unitValid: boolean;
      rawUnit: string;
      note: string | null;
      isExplicitRevision: boolean;
    }
  | {
      kind: 'annual_return';
      shareholders: number;
    }
  | {
      kind: 'share_allotment';
      shares: number;
      raised: MonetaryAmount | null;
    }
  | {
      kind: 'loan_registered' | 'loan_repaid';
      lender: string;
      lenderNormalized: string;
      amount: MonetaryAmount | null;
    }
  | {
      kind: 'director_joined' | 'director_left';
      name: string;
      nameNormalized: string;
    }
  | {
      kind: 'other';
      fields: Record<string, unknown>;
    };

export interface NormalizedFilingRecord {
  /** Unique internal key (stable across merges/conflicts). */
  recordKey: string;
  /** Original filing identifier from JSON. */
  id: string;
  /** Original form string from JSON (trimmed). */
  form: string;
  /** All raw source array indices represented by this record (>1 when deduplicated). */
  sourceIndices: number[];
  /** Normalized ISO filing date (YYYY-MM-DD). Never assumed to be legal effective date. */
  filedDate: string;
  /** All original date formats seen (useful when duplicates differed in format). */
  originalDateFormats: DateInputFormat[];
  /** Explicit financial_year field from source, if valid. */
  explicitFinancialYear: string | null;
  /** Financial year used to place this record on the timeline. */
  timelineFinancialYear: string | null;
  /** Whether timelineFinancialYear came from the explicit field or filing date. */
  financialYearSource: FinancialYearSource;
  /** Preserved raw fields and units before normalization. */
  originalValues: OriginalRecordValues;
  /** Additional raw snapshots when exact semantic duplicates were merged. */
  mergedOriginalValues: OriginalRecordValues[];
  /** Typed normalized payload with exact INR paise values. */
  payload: NormalizedPayload;
  /** Canonical semantic fingerprint used for deduplication/conflict detection. */
  semanticKey: string;
  /** Lifecycle status after deduplication and revision resolution. */
  reconciliationStatus: ReconciliationStatus;
  /** Set when an explicitly revised Accounts filing supersedes this record. */
  supersededById: string | null;
  /** Set when this record explicitly supersedes earlier Accounts filing ID(s). */
  supersedesIds: string[];
  /** Optional revision note context when relevant. */
  statusReason: string | null;
}

export interface DuplicateGroup {
  filingId: string;
  keptRecordKey: string;
  sourceIndices: number[];
  duplicateCount: number;
  originalDateFormats: DateInputFormat[];
  originalFiledValues: string[];
}

export interface ConflictGroup {
  filingId: string;
  kind: 'conflicting_filing_id' | 'multiple_accounts_without_revision' | 'ambiguous_revision';
  financialYear: string | null;
  recordKeys: string[];
  filingIds: string[];
  sourceIndices: number[];
  reason: string;
}

export interface RevisionResolution {
  financialYear: string;
  activeFilingId: string;
  activeRecordKey: string;
  supersededFilingIds: string[];
  supersededRecordKeys: string[];
  revisionNote: string;
}

export interface QuarantinedRecord {
  sourceIndex: number;
  filingId: string | null;
  form: string | null;
  financialYear: string | null;
  /** Preserved best-effort original values (e.g., raw revenue, profit, unit, filed) for inspection. */
  originalValues: OriginalRecordValues | null;
  reasons: string[];
  issueCategory: DataQualityCategory;
  raw: unknown;
}

export interface NormalizedDataset {
  records: NormalizedFilingRecord[];
  activeRecords: NormalizedFilingRecord[];
  duplicateGroups: DuplicateGroup[];
  conflictGroups: ConflictGroup[];
  revisionResolutions: RevisionResolution[];
  quarantinedRecords: QuarantinedRecord[];
}

/* -------------------------------------------------------------------------- */
/* Representation 3: Derived Financial Metrics, Timeline & Quality Findings   */
/* -------------------------------------------------------------------------- */

export type AccountsStatus =
  | 'reported'
  | 'revised'
  | 'missing'
  | 'conflict'
  | 'invalid_unit'
  | 'invalid_record';

export type AnnualReturnStatus = 'present' | 'missing' | 'conflict' | 'invalid_record';

export type ComparisonUnavailableReason =
  | 'first_year_in_coverage'
  | 'missing_current_year'
  | 'missing_previous_year'
  | 'conflict_current_year'
  | 'conflict_previous_year'
  | 'invalid_unit_current_year'
  | 'invalid_unit_previous_year'
  | 'invalid_record_current_year'
  | 'invalid_record_previous_year'
  | 'zero_baseline'
  | 'negative_baseline'
  | 'profit_loss_swing'
  | 'loss_to_loss'
  | 'suspicious_current_year'
  | 'suspicious_previous_year';

export type NonComparableReason =
  | 'partial_previous_year_incorporation'
  | 'partial_current_year_incorporation';

export type ProfitDirection = 'profit' | 'loss' | 'breakeven';

export type VariationKind =
  | 'isolated_outlier'
  | 'sustained_shift'
  | 'small_baseline_effect';

export interface YoYComparison {
  previousFinancialYear: string | null;
  previousPaise: bigint | null;
  currentPaise: bigint | null;
  /** Exact absolute difference in paise (current - previous) when both years have valid values and no gap/conflict. */
  absoluteChangePaise: bigint | null;
  /** Exact formatted signed INR change string (e.g., "+720000" or "-4080000"). */
  absoluteChangeInrExact: string | null;
  /** Percentage growth rounded to 2 decimal places ONLY when meaningful and non-misleading. */
  percentChange: number | null;
  /** Reason percentage change was withheld (null when percentChange is populated). */
  percentUnavailableReason: ComparisonUnavailableReason | null;
  /** True when growth is retained mathematically but may not be apples-to-apples (e.g., partial baseline year). */
  isPotentiallyNonComparable: boolean;
  nonComparableReason: NonComparableReason | null;
  nonComparableFilingIds: string[];
  /** Descriptive plain-English phrase (mandatory for profit↔loss swings, helpful everywhere). */
  description: string | null;
  /** Set when profit changed sign or crossed zero. */
  transitionType:
    | 'loss_to_profit'
    | 'profit_to_loss'
    | 'loss_to_breakeven'
    | 'breakeven_to_loss'
    | 'profit_to_breakeven'
    | 'breakeven_to_profit'
    | 'same_sign'
    | null;
  sourceFilingIds: string[];
}

export interface TimelineEntry {
  entryId: string;
  recordKey: string;
  filingId: string;
  form: string;
  filedDate: string;
  dateIsFilingDateOnly: true;
  timelineFinancialYear: string | null;
  financialYearSource: FinancialYearSource;
  summary: string;
  reconciliationStatus: ReconciliationStatus;
  amount: MonetaryAmount | null;
  sourceFilingIds: string[];
  /** Indicates whether this record is referenced in an unresolved review finding. */
  flaggedForReview: boolean;
}

export interface ExcludedAccountsSnapshot {
  filingId: string | null;
  sourceIndex: number;
  rawFiled: unknown;
  originalUnit: string | null;
  originalRevenue: { value: number; unit: string | null } | null;
  originalProfit: { value: number; unit: string | null } | null;
  issueCategory: DataQualityCategory;
  reasons: string[];
  explanation: string;
  relatedIssueIds: string[];
}

export interface FinancialMetricTraceability {
  /** Single active Accounts filing ID used for revenue, profit, and margin calculations. */
  selectedAccountsFilingId: string | null;
  /** Superseded earlier Accounts filing ID(s) retained for audit when a revision is selected. */
  supersededAccountsFilingIds: string[];
  /** Conflicting Accounts filing IDs when no unique filing could be selected. */
  conflictingAccountsFilingIds: string[];
  /** Quarantined/excluded Accounts filing IDs for this FY (e.g., invalid date or invalid unit). */
  excludedAccountsFilingIds: string[];
  /** Active Annual return filing ID used for shareholder count, if unambiguous. */
  annualReturnFilingId: string | null;
  /** Non-financial corporate events occurring in this FY (kept strictly separate from calculation sources). */
  corporateEventFilingIds: string[];
}

export interface FinancialYearMetrics {
  financialYear: string;
  startYear: number;
  label: string;
  accountsStatus: AccountsStatus;
  activeAccountsFilingId: string | null;
  activeAccountsFiledDate: string | null;
  supersededAccountsFilingIds: string[];
  conflictingAccountsFilingIds: string[];
  /** Excluded Accounts records (e.g., invalid date or invalid unit) preserved for inspection. */
  excludedAccountsRecords: ExcludedAccountsSnapshot[];
  /** Original reported values & units preserved for the selected active filing. */
  originalRevenue: { value: number; unit: string } | null;
  originalProfit: { value: number; unit: string } | null;
  revenue: MonetaryAmount | null;
  profit: MonetaryAmount | null;
  profitDirection: ProfitDirection | null;
  /** Profit margin percentage rounded to 2 dp; null when revenue is missing, zero, or negative. */
  profitMarginPercent: number | null;
  profitMarginUnavailableReason:
    | 'missing_accounts'
    | 'zero_revenue'
    | 'negative_revenue'
    | 'conflict'
    | 'invalid_unit'
    | 'invalid_record'
    | null;
  /** True when an Incorporation filing falls after April 1 of this FY (potential partial reporting period). */
  isPotentiallyPartialYear: boolean;
  partialYearReason: 'incorporation_after_fy_start' | null;
  partialYearFilingIds: string[];
  yoyRevenue: YoYComparison;
  yoyProfit: YoYComparison;
  annualReturnStatus: AnnualReturnStatus;
  annualReturnFilingId: string | null;
  shareholders: number | null;
  events: TimelineEntry[];
  hasSuspiciousVariation: boolean;
  hasConflict: boolean;
  warningIssueIds: string[];
  /** Separated references distinguishing financial calculation sources from corporate events. */
  traceability: FinancialMetricTraceability;
  /** Union of all filing IDs touching this financial year (Accounts, Annual return, and events). */
  sourceFilingIds: string[];
}

export interface LoanChronologyCheck {
  lender: string;
  amount: MonetaryAmount;
  repaidFilingId: string;
  repaidFiledDate: string;
  registeredFilingId: string;
  registeredFiledDate: string;
  daysDifference: number;
  sourceFilingIds: string[];
}

export interface CoverageSummary {
  startFinancialYear: string | null;
  endFinancialYear: string | null;
  totalYears: number;
  timelineTruncated: boolean;
  reportedAccountsYears: string[];
  missingAccountsYears: string[];
  invalidAccountsYears: string[];
  conflictingAccountsYears: string[];
  revisedAccountsYears: string[];
  suspiciousAccountsYears: string[];
  partialReportingYears: string[];
  annualReturnYears: string[];
  missingAnnualReturnYears: string[];
  invalidAnnualReturnYears: string[];
}

export interface DerivedSummaryMetrics {
  latestReportedAccountsYear: string | null;
  latestReportedRevenue: MonetaryAmount | null;
  latestReportedProfit: MonetaryAmount | null;
  latestReportedFilingId: string | null;
  lossYears: string[];
  profitYears: string[];
  breakevenYears: string[];
  zeroRevenueYears: string[];
  totalShareAllotmentRaised: MonetaryAmount | null;
  shareAllotmentFilingIds: string[];
  incorporationCapital: MonetaryAmount | null;
  incorporationFilingIds: string[];
  latestShareholdersCount: number | null;
  latestShareholdersYear: string | null;
  latestShareholdersFilingId: string | null;
}

/* -------------------------------------------------------------------------- */
/* Data Quality Report                                                        */
/* -------------------------------------------------------------------------- */

export type DataQualityStatus =
  | 'auto_resolved'
  | 'unavailable_information'
  | 'needs_review';

export type DataQualitySeverity = 'high' | 'medium' | 'low' | 'info';

export type DataQualityCategory =
  | 'invalid_input'
  | 'empty_dataset'
  | 'malformed_record'
  | 'invalid_date'
  | 'invalid_financial_year'
  | 'unknown_monetary_unit'
  | 'sub_paisa_precision'
  | 'duplicate_record'
  | 'date_format_normalized'
  | 'conflicting_filing_id'
  | 'revised_filing'
  | 'orphan_revised_filing'
  | 'multiple_accounts_without_revision'
  | 'ambiguous_revision'
  | 'missing_accounts_year'
  | 'incomplete_annual_return_coverage'
  | 'suspicious_financial_variation'
  | 'loan_chronology_conflict'
  | 'unmatched_loan_repayment'
  | 'zero_revenue'
  | 'negative_revenue'
  | 'unrecognized_form_type'
  | 'timeline_cap_exceeded';

export interface DataQualityFinding {
  id: string;
  category: DataQualityCategory;
  status: DataQualityStatus;
  severity: DataQualitySeverity;
  /** Optional subtype for unusual financial variations (distinguishes review-worthy shifts from confirmed errors). */
  variationKind?: VariationKind;
  relatedFilingIds: string[];
  relatedSourceIndices: number[];
  relatedFinancialYear: string | null;
  relatedFinancialYears: string[];
  whatHappened: string;
  whyItMatters: string;
  howItWasHandled: string;
  requiresManualVerification: boolean;
}

export type ProcessingNoteCategory =
  | 'monetary_unit_standardization'
  | 'partial_first_reporting_period';

/**
 * Informational processing transparency note (separate from warnings and data-quality anomalies).
 */
export interface ProcessingNote {
  id: string;
  category: ProcessingNoteCategory;
  title: string;
  explanation: string;
  details: Record<string, string | number | string[]>;
  relatedFinancialYears: string[];
  sourceFilingIds: string[];
}

export interface DataQualitySummary {
  total: number;
  autoResolvedCount: number;
  unavailableInformationCount: number;
  needsReviewCount: number;
  manualVerificationCount: number;
  bySeverity: Record<DataQualitySeverity, number>;
}

export interface DataQualityReport {
  summary: DataQualitySummary;
  findings: DataQualityFinding[];
}

/* -------------------------------------------------------------------------- */
/* Deterministic Business Narrative                                           */
/* -------------------------------------------------------------------------- */

export type NarrativeCategory =
  | 'overview'
  | 'revenue_profit'
  | 'profit_loss_shift'
  | 'gap_or_unavailable'
  | 'data_quality'
  | 'corporate_event'
  | 'methodology_note';

export interface NarrativeObservation {
  id: string;
  category: NarrativeCategory;
  financialYear: string | null;
  text: string;
  sourceFilingIds: string[];
  relatedIssueIds: string[];
}

export interface BusinessNarrative {
  overview: string;
  observations: NarrativeObservation[];
}

/* -------------------------------------------------------------------------- */
/* Complete Pipeline Output                                                   */
/* -------------------------------------------------------------------------- */

export interface DerivedDataset {
  coverage: CoverageSummary;
  summary: DerivedSummaryMetrics;
  financialYears: FinancialYearMetrics[];
  timeline: TimelineEntry[];
  loanChronologyConflicts: LoanChronologyCheck[];
  processingNotes: ProcessingNote[];
  dataQuality: DataQualityReport;
  narrative: BusinessNarrative;
}

export interface ProcessedCompanyReport {
  config: ProcessingConfig;
  source: SourceDataset;
  normalized: NormalizedDataset;
  derived: DerivedDataset;
}
