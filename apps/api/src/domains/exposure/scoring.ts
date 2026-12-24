import type { ExposureCategory, ExposureSeverity, Finding } from './types';

// Weight each severity takes off the score of its asset. The Exposure page shows the same numbers.
const SEVERITY_WEIGHT: Record<ExposureSeverity, number> = { CRITICAL: 40, HIGH: 20, MEDIUM: 10, LOW: 5, INFO: 0 };

const CATEGORIES: ExposureCategory[] = ['network', 'cloud_storage', 'dns', 'iam', 'web_headers'];

export interface ExposureScore {
  score: number;
  grade: string;
  status: string;
  breakdown: Record<ExposureCategory, number>;
}

export interface CheckedAsset {
  value: string;
  /** What was looked at on it. */
  checks: string[];
}

/** Half the average, half the weakest: more hosts do not sink the score by themselves, and one bad host cannot hide among good ones. */
function combine(findings: Finding[], assets: string[]): number {
  const scores = new Map(assets.map((a) => [a, 100]));
  for (const f of findings) {
    scores.set(f.asset_value, Math.max(0, (scores.get(f.asset_value) ?? 100) - (SEVERITY_WEIGHT[f.severity] ?? 0)));
  }
  const values = [...scores.values()];
  if (!values.length) return 100;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length + Math.min(...values)) / 2);
}

/**
 * 0-100 score, letter grade and health per category (higher = safer).
 * An asset counts as clean only where something looked at it.
 */
export function computeExposureScore(findings: Finding[], assets: CheckedAsset[] = []): ExposureScore {
  const score = combine(findings, assets.filter((a) => a.checks.length).map((a) => a.value));
  const grade = score >= 90 ? 'A' : score >= 80 ? 'B' : score >= 70 ? 'C' : score >= 55 ? 'D' : 'F';
  const status =
    score >= 90 ? 'Secure' : score >= 70 ? 'Elevated Risk' : score >= 55 ? 'High Risk' : 'Critical Exposure';
  const breakdown = Object.fromEntries(
    CATEGORIES.map((c) => [
      c,
      combine(findings.filter((f) => f.category === c), assets.filter((a) => a.checks.includes(c)).map((a) => a.value)),
    ])
  ) as Record<ExposureCategory, number>;
  return { score, grade, status, breakdown };
}
