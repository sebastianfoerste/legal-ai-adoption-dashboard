import type { Severity } from "./schema";
import healthConfig from "../data/health-config.json";

export interface HealthInput {
  seats: number;
  activeUsers: number;
  weeklyActiveUsers: number[];
  openBlockers: Severity[];
  /** Draft outputs produced and how many a human reviewer verified. Omit when not captured. */
  draftOutputs?: number;
  verifiedOutputs?: number;
}
export type HealthBand = "at_risk" | "needs_attention" | "steady" | "healthy";
export type HealthComponent = "reviewedCompletion";
export interface HealthBreakdown {
  utilizationPts: number;
  trendPts: number;
  reviewedCompletionPts: number | null; // null = not captured, not zero
  penalty: number; // 0..maxPenalty
}
export interface HealthResult {
  score: number;
  band: HealthBand;
  breakdown: HealthBreakdown;
  unknownComponents: HealthComponent[];
  /** The published formula behind the score; null when another configuration was passed in. */
  formulaVersion: string | null;
}

/**
 * Names the formula: the weights and penalties in data/health-config.json, the band floors
 * below and the arithmetic of `computeHealth`. Raise it with any change to one of them, so
 * that scores from different formulas are never read as one series. lib/health-version.test.ts
 * fails on a change without a new version; docs/MEASUREMENT_DICTIONARY.md, section 7, lists
 * the versions.
 */
export const HEALTH_FORMULA_VERSION = "legal-ai-adoption.health-score.v2";

/** The lowest score in each band above "at risk". Shown to users by lib/health-explain.ts. */
export const BAND_FLOORS = { needs_attention: 40, steady: 60, healthy: 80 } as const;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * Adoption health: how well the licensed product is used and whether its output survives
 * human review. It is a triage aid. It does not say whether an account should expand and
 * it does not predict renewal; see lib/engagement/expansion.ts and renewal.ts for those.
 *
 * Feedback routed to Product is deliberately not an input: forwarding a complaint is a
 * vendor process step and leaves the customer's outcome unchanged.
 *
 * Zero seats count as zero licence use here, unlike the rates shown beside the score, which
 * read Unknown. It is part of the published arithmetic; changing it needs a new version.
 */
export function computeHealth(input: HealthInput, config = healthConfig): HealthResult {
  const utilization = input.seats > 0 ? clamp(input.activeUsers / input.seats, 0, 1) : 0;

  const first = input.weeklyActiveUsers[0] ?? 0;
  const last = input.weeklyActiveUsers[input.weeklyActiveUsers.length - 1] ?? 0;
  const rawTrend = (last - first) / Math.max(first, 1); // growth ratio
  const trendNorm = clamp((rawTrend + 1) / 2, 0, 1);

  const drafts = input.draftOutputs ?? 0;
  const reviewedCompletion =
    drafts > 0 ? clamp((input.verifiedOutputs ?? 0) / drafts, 0, 1) : null;

  // An unknown component is left out and the known weights are rescaled to 100, so a
  // missing measurement neither rewards nor punishes the account.
  const w = config.weights;
  const knownWeight =
    w.utilization + w.trend + (reviewedCompletion === null ? 0 : w.reviewedCompletion);
  const scale = knownWeight > 0 ? 100 / knownWeight : 0;
  const utilizationPts = scale * w.utilization * utilization;
  const trendPts = scale * w.trend * trendNorm;
  const reviewedCompletionPts =
    reviewedCompletion === null ? null : scale * w.reviewedCompletion * reviewedCompletion;
  const base = utilizationPts + trendPts + (reviewedCompletionPts ?? 0);

  const p = config.penalties;
  const penalty = Math.min(
    p.maxPenalty,
    input.openBlockers.reduce(
      (sum, s) =>
        sum + (s === "high" ? p.highBlocker : s === "medium" ? p.mediumBlocker : p.lowBlocker),
      0,
    ),
  );

  const score = Math.round(clamp(base - penalty, 0, 100));

  const band: HealthBand =
    score < BAND_FLOORS.needs_attention
      ? "at_risk"
      : score < BAND_FLOORS.steady
        ? "needs_attention"
        : score < BAND_FLOORS.healthy
          ? "steady"
          : "healthy";

  return {
    score,
    band,
    breakdown: { utilizationPts, trendPts, reviewedCompletionPts, penalty },
    unknownComponents: reviewedCompletion === null ? ["reviewedCompletion"] : [],
    formulaVersion: config === healthConfig ? HEALTH_FORMULA_VERSION : null,
  };
}
