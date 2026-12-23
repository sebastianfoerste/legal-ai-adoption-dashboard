import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import healthConfig from "../data/health-config.json";
import { BAND_FLOORS, HEALTH_FORMULA_VERSION, computeHealth, type HealthInput } from "./health";
import { UNPUBLISHED_FORMULA_LABEL, formulaLabel } from "./health-explain";

interface PublishedFormula {
  weights: Record<string, number>;
  penalties: Record<string, number>;
  bandFloors: Record<string, number>;
  /** Inputs with the score worked out by hand, so a change to the arithmetic shows as well. */
  references: { input: HealthInput; score: number }[];
}

/**
 * The published formulas, one entry per version. When a test below fails because a weight, a
 * penalty, a band floor or the arithmetic changed, raise HEALTH_FORMULA_VERSION, add an entry
 * here and add a row to the version history in docs/MEASUREMENT_DICTIONARY.md, section 7. Do
 * not edit an entry that is already published: scores with that version were exported.
 * Version 1 is described in the dictionary only, because its code is no longer in the repository.
 */
const PUBLISHED: Record<string, PublishedFormula> = {
  "legal-ai-adoption.health-score.v2": {
    weights: { utilization: 0.45, trend: 0.25, reviewedCompletion: 0.3 },
    penalties: { highBlocker: 12, mediumBlocker: 6, lowBlocker: 2, maxPenalty: 40 },
    bandFloors: { needs_attention: 40, steady: 60, healthy: 80 },
    references: [
      {
        // 45 × 0.90 + 25 × 0.75 + 30 × 128/150 − 6 = 78.85
        input: {
          seats: 50, activeUsers: 45, weeklyActiveUsers: [30, 45], openBlockers: ["medium"],
          draftOutputs: 150, verifiedOutputs: 128,
        },
        score: 79,
      },
      {
        // Reviewed output not captured: (45 × 0.90 + 25 × 0.75) ÷ 0.70 = 84.64
        input: { seats: 50, activeUsers: 45, weeklyActiveUsers: [30, 45], openBlockers: [] },
        score: 85,
      },
      {
        // 45 × 0.55 + 25 × 11/24 + 30 × 0.25 − (12 + 6 + 2) = 23.71
        input: {
          seats: 40, activeUsers: 22, weeklyActiveUsers: [24, 18, 22], openBlockers: ["high", "medium", "low"],
          draftOutputs: 40, verifiedOutputs: 10,
        },
        score: 24,
      },
      {
        // Penalty 48 capped at 40: 45 + 25 × 0.55 + 30 − 40 = 48.75
        input: {
          seats: 40, activeUsers: 40, weeklyActiveUsers: [40, 44], openBlockers: ["high", "high", "high", "high"],
          draftOutputs: 10, verifiedOutputs: 10,
        },
        score: 49,
      },
      {
        // Every share is capped at 1, so more active users than seats cannot exceed 100.
        input: {
          seats: 20, activeUsers: 25, weeklyActiveUsers: [5, 25], openBlockers: [],
          draftOutputs: 10, verifiedOutputs: 12,
        },
        score: 100,
      },
    ],
  },
};

const FAILURE = "the health formula changed without a new HEALTH_FORMULA_VERSION; see the comment in lib/health-version.test.ts";
const published = PUBLISHED[HEALTH_FORMULA_VERSION];

describe("health formula version", () => {
  it("has a published entry for the current version", () => {
    expect(published, `no published entry for ${HEALTH_FORMULA_VERSION}`).toBeDefined();
  });

  it("keeps the weights, penalties and band floors of the version it states", () => {
    expect(healthConfig.weights, FAILURE).toEqual(published.weights);
    expect(healthConfig.penalties, FAILURE).toEqual(published.penalties);
    expect({ ...BAND_FLOORS }, FAILURE).toEqual(published.bandFloors);
  });

  it("keeps the arithmetic of the version it states", () => {
    for (const { input, score } of published.references) {
      expect(computeHealth(input).score, FAILURE).toBe(score);
    }
  });

  it("is returned with every score", () => {
    for (const { input } of published.references) {
      expect(computeHealth(input).formulaVersion).toBe(HEALTH_FORMULA_VERSION);
    }
  });

  it("is not claimed for a score from another configuration", () => {
    const custom = { ...healthConfig, weights: { utilization: 1, trend: 0, reviewedCompletion: 0 } };
    const result = computeHealth(published.references[0].input, custom);
    expect(result.formulaVersion).toBeNull();
    expect(formulaLabel(result.formulaVersion)).toBe(UNPUBLISHED_FORMULA_LABEL);
  });

  it("has a short label for the score caption", () => {
    expect(formulaLabel(HEALTH_FORMULA_VERSION)).toBe("formula v2");
  });

  it("has a row in the version history with its weights, penalties and band floors", () => {
    const dictionary = readFileSync(join(__dirname, "..", "docs", "MEASUREMENT_DICTIONARY.md"), "utf8");
    const history = dictionary.split("### Formula versions")[1] ?? "";
    const row = history.split("\n").find((line) => line.startsWith(`| \`${HEALTH_FORMULA_VERSION}\` |`));
    expect(row, `no history row for ${HEALTH_FORMULA_VERSION}`).toBeDefined();
    const w = healthConfig.weights;
    const p = healthConfig.penalties;
    for (const text of [
      `licence use ${w.utilization.toFixed(2)}`,
      `trend ${w.trend.toFixed(2)}`,
      `reviewed output ${w.reviewedCompletion.toFixed(2)}`,
      `${p.highBlocker} / ${p.mediumBlocker} / ${p.lowBlocker}, at most ${p.maxPenalty}`,
      Object.values(BAND_FLOORS).join(" / "),
    ]) {
      expect(row).toContain(text);
    }
  });
});
