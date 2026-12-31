export interface SyntheticBundle {
  company: string;
  note?: string;
  filings: unknown[];
}

export function makeBundle(
  filings: unknown[],
  company = 'Fixture Manufacturing Private Limited',
): SyntheticBundle {
  return {
    company,
    note: 'Synthetic fixture for automated testing.',
    filings,
  };
}

/**
 * Deterministic Fisher-Yates shuffle using a simple seeded LCG so tests are repeatable.
 */
export function seededShuffle<T>(items: readonly T[], seed: number): T[] {
  const copy = [...items];
  let state = seed >>> 0;
  for (let i = copy.length - 1; i > 0; i -= 1) {
    state = (1664525 * state + 1013904223) >>> 0;
    const j = state % (i + 1);
    const temp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = temp;
  }
  return copy;
}
