import { describe, expect, it } from 'vitest';
import {
  computePercentBigInt,
  formatInrCompact,
  formatInrExact,
  isRatioAtLeast,
  normalizeMonetaryAmount,
  paiseToInrExactString,
} from '../processing/money';

describe('normalizeMonetaryAmount', () => {
  it('converts rupees, lakhs, and crores into exact BigInt paise without floating-point drift', () => {
    const rupees = normalizeMonetaryAmount(1840000, 'rupees');
    expect(rupees.ok).toBe(true);
    if (rupees.ok) {
      expect(rupees.amount.paise).toBe(184_000_000n);
      expect(rupees.amount.inrExact).toBe('1840000');
      expect(rupees.amount.originalUnit).toBe('rupees');
    }

    const lakhs = normalizeMonetaryAmount(96.4, 'lakhs');
    expect(lakhs.ok).toBe(true);
    if (lakhs.ok) {
      expect(lakhs.amount.paise).toBe(964_000_000n);
      expect(lakhs.amount.inrExact).toBe('9640000');
    }

    const crores = normalizeMonetaryAmount(6.38, 'crores');
    expect(crores.ok).toBe(true);
    if (crores.ok) {
      expect(crores.amount.paise).toBe(6_380_000_000n);
      expect(crores.amount.inrExact).toBe('63800000');
    }

    // Classic IEEE-754 floating-point traps (19.99 * 100000 = 1999000.0000000002 in float)
    const trap1 = normalizeMonetaryAmount(19.99, 'lakhs');
    expect(trap1.ok && trap1.amount.paise).toBe(199_900_000n);
    expect(trap1.ok && trap1.amount.inrExact).toBe('1999000');

    const trap2 = normalizeMonetaryAmount(1.15, 'rupees');
    expect(trap2.ok && trap2.amount.paise).toBe(115n);
    expect(trap2.ok && trap2.amount.inrExact).toBe('1.15');

    const trap3 = normalizeMonetaryAmount(0.07, 'crores');
    expect(trap3.ok && trap3.amount.paise).toBe(70_000_000n);
    expect(trap3.ok && trap3.amount.inrExact).toBe('700000');
  });

  it('preserves negative values and zero accurately', () => {
    const loss = normalizeMonetaryAmount(-22.6, 'lakhs');
    expect(loss.ok).toBe(true);
    if (loss.ok) {
      expect(loss.amount.paise).toBe(-226_000_000n);
      expect(loss.amount.inrExact).toBe('-2260000');
    }

    const zero = normalizeMonetaryAmount(0, 'crores');
    expect(zero.ok).toBe(true);
    if (zero.ok) {
      expect(zero.amount.paise).toBe(0n);
      expect(zero.amount.inrExact).toBe('0');
    }
  });

  it('accepts singular/case-insensitive units and rejects unknown units', () => {
    expect(normalizeMonetaryAmount(10, ' Lakh ').ok).toBe(true);
    expect(normalizeMonetaryAmount(2, 'CRORE').ok).toBe(true);
    expect(normalizeMonetaryAmount(500, 'INR').ok).toBe(true);

    for (const badUnit of ['thousands', 'millions', 'USD', 'cr', 'lac', '', 'bananas']) {
      const res = normalizeMonetaryAmount(10, badUnit);
      expect(res.ok, `expected unit "${badUnit}" to be rejected`).toBe(false);
      if (!res.ok) expect(res.code).toBe('unknown_unit');
    }
  });

  it('flags and rounds sub-paisa precision half-away-from-zero', () => {
    const res = normalizeMonetaryAmount(1.235, 'rupees');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.amount.hadSubPaisaPrecision).toBe(true);
      expect(res.amount.paise).toBe(124n);
      expect(res.amount.inrExact).toBe('1.24');
    }
  });

  it('computes exact percentages, ratios, and Indian formatting', () => {
    expect(computePercentBigInt(78_000_000n, 184_000_000n)).toBe(42.39);
    expect(computePercentBigInt(1n, 0n)).toBeNull();
    expect(isRatioAtLeast(1000n, 100n, 10)).toBe(true);
    expect(isRatioAtLeast(999n, 100n, 10)).toBe(false);

    expect(paiseToInrExactString(-31_000_050n)).toBe('-310000.50');
    expect(formatInrExact(1_200_000_000n)).toBe('₹1,20,00,000');
    expect(formatInrCompact(6_380_000_000n)).toBe('₹6.38 crore');
    expect(formatInrCompact(-226_000_000n)).toBe('-₹22.60 lakh');
    expect(formatInrCompact(7_700_000n)).toBe('₹77,000');
  });
});
