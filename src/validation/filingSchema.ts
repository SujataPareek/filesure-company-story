import { z } from 'zod';

/**
 * Root envelope schema: validates the top-level company filing bundle while keeping
 * `filings` entries as `unknown[]` so a single malformed filing never blocks valid siblings.
 */
export const rootEnvelopeSchema = z.object({
  company: z.string().trim().min(1).nullable().optional(),
  note: z.string().nullable().optional(),
  filings: z.array(z.unknown()),
});

/**
 * Common header fields present on every filing record.
 */
export const baseFilingSchema = z.object({
  id: z.string().trim().min(1, 'Filing id must be a non-empty string.'),
  form: z.string().trim().min(1, 'Filing form must be a non-empty string.'),
  filed: z.string().trim().min(1, 'Filing date must be a non-empty string.'),
  financial_year: z.string().trim().min(1).nullable().optional(),
});

const finiteNumberSchema = z.number().refine(Number.isFinite, {
  message: 'Value must be a finite number.',
});

export const accountsPayloadSchema = z.object({
  unit: z.string().trim().min(1, 'Accounts unit must be a non-empty string.'),
  revenue: finiteNumberSchema,
  profit: finiteNumberSchema,
  note: z.string().nullable().optional(),
});

export const annualReturnPayloadSchema = z.object({
  shareholders: finiteNumberSchema.refine(
    (n) => Number.isInteger(n) && n >= 0,
    'Shareholders must be a non-negative integer.',
  ),
});

export const incorporationPayloadSchema = z.object({
  directors: z.array(z.string().trim().min(1)),
  capital_inr: finiteNumberSchema.refine((n) => n >= 0, 'Capital must be non-negative.'),
});

export const shareAllotmentPayloadSchema = z.object({
  shares: finiteNumberSchema.refine(
    (n) => Number.isInteger(n) && n >= 0,
    'Shares must be a non-negative integer.',
  ),
  raised_inr: finiteNumberSchema.refine((n) => n >= 0, 'Raised amount must be non-negative.'),
});

export const loanPayloadSchema = z.object({
  lender: z.string().trim().min(1, 'Lender name must be a non-empty string.'),
  amount_inr: finiteNumberSchema.refine((n) => n >= 0, 'Loan amount must be non-negative.'),
});

export const directorChangePayloadSchema = z.object({
  name: z.string().trim().min(1, 'Director name must be a non-empty string.'),
});

export function formatZodIssues(error: z.ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join('.')}: ` : '';
      return `${path}${issue.message}`;
    })
    .join('; ');
}

export function extractBestEffortString(record: unknown, key: string): string | null {
  if (record === null || typeof record !== 'object' || Array.isArray(record)) {
    return null;
  }
  const value = (record as Record<string, unknown>)[key];
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  return null;
}
