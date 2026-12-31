import type { CanonicalMonetaryUnit, MonetaryAmount } from '../types/filings';

/**
 * Power-of-10 shift to convert a unit directly into integer paise (1 INR = 100 paise):
 * - rupees: × 10^2
 * - lakhs:  × 10^5 × 10^2 = × 10^7
 * - crores: × 10^7 × 10^2 = × 10^9
 */
const UNIT_PAISE_EXPONENT: Readonly<Record<CanonicalMonetaryUnit, number>> = {
  rupees: 2,
  lakhs: 7,
  crores: 9,
};

const UNIT_ALIASES: Readonly<Record<string, CanonicalMonetaryUnit>> = {
  rupee: 'rupees',
  rupees: 'rupees',
  inr: 'rupees',
  lakh: 'lakhs',
  lakhs: 'lakhs',
  crore: 'crores',
  crores: 'crores',
};

export function normalizeMonetaryUnit(
  unit: string,
): CanonicalMonetaryUnit | null {
  const key = unit.trim().toLowerCase();
  return UNIT_ALIASES[key] ?? null;
}

/**
 * Converts a finite JS number (including scientific notation like "1.5e-4" or "2e8")
 * into exact integer BigInt paise using string decimal shifting — zero floating-point multiplication.
 */
function decimalToBigIntPaise(
  value: number,
  paiseExponent: number,
): { paise: bigint; hadSubPaisaPrecision: boolean } {
  if (!Number.isFinite(value)) {
    throw new Error(`Monetary value must be finite, received: ${value}`);
  }
  if (value === 0) {
    return { paise: 0n, hadSubPaisaPrecision: false };
  }

  const raw = String(value).trim();
  const match = /^([+-]?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!match) {
    throw new Error(`Cannot parse numeric value "${raw}" into decimal paise.`);
  }

  const isNegative = match[1] === '-';
  const integerPart = match[2] ?? '0';
  const fractionalPart = match[3] ?? '';
  const sciExponent = match[4] ? Number(match[4]) : 0;

  const digits = integerPart + fractionalPart;
  const shift = paiseExponent + sciExponent - fractionalPart.length;

  let magnitude: bigint;
  let hadSubPaisaPrecision = false;

  if (shift >= 0) {
    magnitude = BigInt(digits + '0'.repeat(shift));
  } else {
    const cutIndex = digits.length + shift;
    const kept = cutIndex > 0 ? digits.slice(0, cutIndex) : '0';
    const dropped = cutIndex >= 0 ? digits.slice(cutIndex) : '0'.repeat(-cutIndex) + digits;

    // Detect non-zero discarded digits (sub-paisa precision)
    hadSubPaisaPrecision = /[1-9]/.test(dropped);
    magnitude = BigInt(kept);

    // Round half away from zero
    const firstDropped = dropped[0];
    if (firstDropped !== undefined && firstDropped >= '5') {
      magnitude += 1n;
    }
  }

  const signed = isNegative && magnitude !== 0n ? -magnitude : magnitude;
  return { paise: signed, hadSubPaisaPrecision };
}

/**
 * Formats exact integer paise as a lossless canonical INR decimal string.
 * Examples:
 *   0n         -> "0"
 *   184000000n -> "1840000"
 *   -31000050n -> "-310000.50"
 */
export function paiseToInrExactString(paise: bigint): string {
  if (paise === 0n) return '0';
  const isNegative = paise < 0n;
  const abs = isNegative ? -paise : paise;
  const whole = abs / 100n;
  const frac = abs % 100n;
  const sign = isNegative ? '-' : '';
  if (frac === 0n) {
    return `${sign}${whole.toString()}`;
  }
  return `${sign}${whole.toString()}.${frac.toString().padStart(2, '0')}`;
}

export function normalizeMonetaryAmount(
  value: unknown,
  unit: unknown,
):
  | { ok: true; amount: MonetaryAmount }
  | { ok: false; reason: string; code: 'invalid_value' | 'unknown_unit' } {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return {
      ok: false,
      code: 'invalid_value',
      reason: `Expected a finite numeric monetary value, received ${JSON.stringify(value)}.`,
    };
  }
  if (typeof unit !== 'string') {
    return {
      ok: false,
      code: 'unknown_unit',
      reason: `Expected a monetary unit string (rupees, lakhs, or crores), received ${JSON.stringify(unit)}.`,
    };
  }

  const canonicalUnit = normalizeMonetaryUnit(unit);
  if (!canonicalUnit) {
    return {
      ok: false,
      code: 'unknown_unit',
      reason: `Unknown monetary unit "${unit}". Supported units: rupees, lakhs, crores.`,
    };
  }

  const { paise, hadSubPaisaPrecision } = decimalToBigIntPaise(
    value,
    UNIT_PAISE_EXPONENT[canonicalUnit],
  );
  const inrExact = paiseToInrExactString(paise);

  return {
    ok: true,
    amount: {
      originalValue: value,
      originalUnit: unit,
      canonicalUnit,
      normalizedUnit: 'INR',
      paise,
      inrExact,
      inrNumber: Number(inrExact),
      hadSubPaisaPrecision,
    },
  };
}

export function sumPaise(values: readonly bigint[]): bigint {
  let total = 0n;
  for (const value of values) {
    total += value;
  }
  return total;
}

export function absBigInt(value: bigint): bigint {
  return value < 0n ? -value : value;
}

/**
 * Computes (numerator / denominator) * 100 rounded half-away-from-zero to 2 decimal places
 * using integer BigInt arithmetic (returns e.g. 423.91 for 423.91%).
 */
export function computePercentBigInt(numerator: bigint, denominator: bigint): number | null {
  if (denominator === 0n) return null;

  const isNegative = (numerator < 0n) !== (denominator < 0n);
  const absNum = absBigInt(numerator);
  const absDen = absBigInt(denominator);

  // Scale by 10,000 (100 for percent × 100 for 2 decimal places = basis points)
  const scaled = absNum * 10_000n;
  let basisPoints = scaled / absDen;
  const remainder = scaled % absDen;

  // Half away from zero: remainder * 2 >= absDen
  if (remainder * 2n >= absDen) {
    basisPoints += 1n;
  }

  const signed = isNegative && basisPoints !== 0n ? -basisPoints : basisPoints;
  return Number(signed) / 100;
}

/**
 * Exact BigInt comparison checking whether `bigger / smaller >= ratioThreshold`
 * without floating-point division drift. Supports fractional thresholds up to 3 decimals.
 */
export function isRatioAtLeast(
  numeratorAbs: bigint,
  denominatorAbs: bigint,
  ratioThreshold: number,
): boolean {
  if (denominatorAbs === 0n) return false;
  const scaledThreshold = BigInt(Math.round(ratioThreshold * 1000));
  return numeratorAbs * 1000n >= denominatorAbs * scaledThreshold;
}

/**
 * Computes a human-readable ratio multiple rounded to 1 or 2 decimals for display narratives.
 */
export function formatRatioMultiple(numeratorAbs: bigint, denominatorAbs: bigint): string {
  if (denominatorAbs === 0n) return 'N/A';
  const scaled = roundDivHalfAway(numeratorAbs * 100n, denominatorAbs);
  const whole = scaled / 100n;
  const frac = scaled % 100n;
  if (frac === 0n) return `${whole.toString()}x`;
  return `${whole.toString()}.${frac.toString().padStart(2, '0')}x`;
}

/**
 * Formats integer paise into Indian numbering grouping (e.g., ₹1,20,00,000 or -₹3,10,000.50).
 */
export function formatInrExact(paise: bigint): string {
  if (paise === 0n) return '₹0';
  const isNegative = paise < 0n;
  const abs = isNegative ? -paise : paise;
  const whole = (abs / 100n).toString();
  const frac = abs % 100n;

  const grouped = formatIndianIntegerDigits(whole);
  const sign = isNegative ? '-' : '';
  if (frac === 0n) {
    return `${sign}₹${grouped}`;
  }
  return `${sign}₹${grouped}.${frac.toString().padStart(2, '0')}`;
}

/**
 * Formats integer paise into concise Indian display units (crore / lakh / ₹)
 * for readable plain-English narratives without losing sign accuracy.
 */
export function formatInrCompact(paise: bigint): string {
  if (paise === 0n) return '₹0';
  const isNegative = paise < 0n;
  const abs = isNegative ? -paise : paise;
  const sign = isNegative ? '-' : '';

  const oneCrorePaise = 1_000_000_000n;
  const oneLakhPaise = 10_000_000n;

  if (abs >= oneCrorePaise) {
    const scaled = roundDivHalfAway(abs * 100n, oneCrorePaise);
    return `${sign}₹${formatScaledFixed(scaled, 2)} crore`;
  }
  if (abs >= oneLakhPaise) {
    const scaled = roundDivHalfAway(abs * 100n, oneLakhPaise);
    return `${sign}₹${formatScaledFixed(scaled, 2)} lakh`;
  }
  return formatInrExact(paise);
}

function roundDivHalfAway(numerator: bigint, denominator: bigint): bigint {
  let quotient = numerator / denominator;
  const remainder = numerator % denominator;
  if (remainder * 2n >= denominator) {
    quotient += 1n;
  }
  return quotient;
}

function formatScaledFixed(scaled: bigint, decimals: number): string {
  const factor = 10n ** BigInt(decimals);
  const whole = (scaled / factor).toString();
  const frac = (scaled % factor).toString().padStart(decimals, '0');
  return `${formatIndianIntegerDigits(whole)}.${frac}`;
}

function formatIndianIntegerDigits(digits: string): string {
  if (digits.length <= 3) return digits;
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${groupedRest},${lastThree}`;
}

/**
 * Helper to create a MonetaryAmount directly from exact paise (e.g., for sums of INR amounts).
 */
export function createAggregateInrAmount(paise: bigint): MonetaryAmount {
  const inrExact = paiseToInrExactString(paise);
  return {
    originalValue: Number(inrExact),
    originalUnit: 'INR',
    canonicalUnit: 'rupees',
    normalizedUnit: 'INR',
    paise,
    inrExact,
    inrNumber: Number(inrExact),
    hadSubPaisaPrecision: false,
  };
}
