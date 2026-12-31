/**
 * Configurable thresholds and rules for financial analysis and anomaly detection.
 * Keep every magic number here so reviewers can inspect or tune behavior easily.
 */
export interface ProcessingConfig {
  /**
   * Order-of-magnitude multiple at or above which a consecutive-year change
   * (jump >= threshold OR drop <= 1/threshold) is flagged as suspicious.
   * Default: 10 (i.e., 10x increase or 90%+ drop to 1/10th or lower).
   */
  suspiciousRatioThreshold: number;
  /**
   * Optional minimum absolute baseline INR value before ratio checks trigger.
   * Default: 0 (checks all non-zero baselines so small-baseline extreme changes are still surfaced with context).
   */
  minBaselineInrForRatioCheck: number;
  /**
   * Baseline INR value below which an extreme ratio multiple is classified as a
   * small-baseline effect (lower severity review note) rather than a high-severity
   * outlier or possible unit-scale discrepancy.
   * Default: 100000 (₹1 lakh).
   */
  smallBaselineInrThreshold: number;
  /**
   * Whether to run the suspicious order-of-magnitude check on same-sign profit changes.
   * Default: true.
   */
  checkProfitRatioThreshold: boolean;
  /**
   * Whether to emit a data-quality finding when annual returns are missing within coverage.
   * Default: true.
   */
  flagMissingAnnualReturns: boolean;
  /**
   * Safeguard cap for continuous FY timeline generation to prevent extreme memory use
   * if malformed dates span millennia (e.g., 1000-01-01 to 9999-01-01).
   * Default: 200 years.
   */
  maxTimelineYears: number;
}

export const DEFAULT_PROCESSING_CONFIG: Readonly<ProcessingConfig> = Object.freeze({
  suspiciousRatioThreshold: 10,
  minBaselineInrForRatioCheck: 0,
  smallBaselineInrThreshold: 100_000,
  checkProfitRatioThreshold: true,
  flagMissingAnnualReturns: true,
  maxTimelineYears: 200,
});

export function resolveProcessingConfig(
  overrides?: Partial<ProcessingConfig>,
): ProcessingConfig {
  const merged: ProcessingConfig = {
    ...DEFAULT_PROCESSING_CONFIG,
    ...overrides,
  };

  if (!Number.isFinite(merged.suspiciousRatioThreshold) || merged.suspiciousRatioThreshold <= 1) {
    merged.suspiciousRatioThreshold = DEFAULT_PROCESSING_CONFIG.suspiciousRatioThreshold;
  }
  if (!Number.isFinite(merged.minBaselineInrForRatioCheck) || merged.minBaselineInrForRatioCheck < 0) {
    merged.minBaselineInrForRatioCheck = DEFAULT_PROCESSING_CONFIG.minBaselineInrForRatioCheck;
  }
  if (!Number.isFinite(merged.smallBaselineInrThreshold) || merged.smallBaselineInrThreshold < 0) {
    merged.smallBaselineInrThreshold = DEFAULT_PROCESSING_CONFIG.smallBaselineInrThreshold;
  }
  if (!Number.isInteger(merged.maxTimelineYears) || merged.maxTimelineYears < 1) {
    merged.maxTimelineYears = DEFAULT_PROCESSING_CONFIG.maxTimelineYears;
  }

  return merged;
}
