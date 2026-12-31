import rawFilingsJson from '../../filings.json';

/**
 * Returns the bundled source dataset without mutating the imported module object.
 */
export function loadDefaultFilings(): unknown {
  return rawFilingsJson;
}

/**
 * Safely parses a JSON text string (e.g., from a file upload or textarea input)
 * without throwing uncaught exceptions into callers.
 */
export function parseFilingsJsonText(
  rawText: string,
): { ok: true; data: unknown } | { ok: false; error: string } {
  if (rawText.trim().length === 0) {
    return { ok: false, error: 'Input JSON text is empty.' };
  }
  try {
    const parsed: unknown = JSON.parse(rawText);
    return { ok: true, data: parsed };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to parse JSON.';
    return { ok: false, error: `Malformed JSON: ${message}` };
  }
}

/**
 * Deep-clones JSON-compatible values safely so processing never mutates or shares
 * mutable references with caller input. Handles circular references gracefully.
 */
export function cloneSourceValue(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => cloneSourceValue(item, seen));
  }

  const out: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    out[key] = cloneSourceValue(entry, seen);
  }
  return out;
}
