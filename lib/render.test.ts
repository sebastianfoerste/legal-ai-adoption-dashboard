import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HealthBadge } from "@/components/HealthBadge";
import { HealthExplanation } from "@/components/HealthExplanation";
import { ScoreChange } from "@/components/ScoreChange";
import { accountHealth } from "./aggregate";
import { HEALTH_FORMULA_VERSION } from "./health";

/** The rendered text, tags removed, so that a test reads what a person reads. */
const text = (html: string): string =>
  html.replace(/<[^>]+>/g, " ").replaceAll("&quot;", '"').replaceAll("&#x27;", "'").replace(/\s+/g, " ").trim();

describe("health score on the page", () => {
  const health = accountHealth("acct-004");

  it("states the formula version in the caption under the score", () => {
    const html = renderToStaticMarkup(createElement(HealthBadge, { health, breakdown: health.breakdown }));
    expect(text(html)).toMatch(/· formula v2$/);
  });

  it("states the full version where the score is explained", () => {
    const shown = text(renderToStaticMarkup(createElement(HealthExplanation, { health, previousScore: 78 })));
    expect(shown).toContain(`Formula version: ${HEALTH_FORMULA_VERSION}`);
    expect(shown).toContain("Since the last QBR: 78 → 81");
  });

  it("claims no version for a score from other weights", () => {
    const shown = text(
      renderToStaticMarkup(createElement(HealthExplanation, { health: { ...health, formulaVersion: null } })),
    );
    expect(shown).toContain("Formula version: none");
    expect(shown).not.toContain(HEALTH_FORMULA_VERSION);
  });
});

describe("change since the last QBR", () => {
  const shown = (previous: number | null) => text(renderToStaticMarkup(createElement(ScoreChange, { score: 67, previous })));

  it("says that no score is stored instead of counting from 0", () => {
    expect(shown(null)).toBe("Last QBR score Unknown");
    expect(shown(null)).not.toContain("+67");
  });

  it("shows a rise, a fall and no change", () => {
    expect(shown(60)).toBe("+7 (QBR ↗)");
    expect(shown(70)).toBe("-3 (QBR ↘)");
    expect(shown(67)).toBe("Stable (QBR)");
    expect(shown(0)).toBe("+67 (QBR ↗)");
  });

  it("reads Unknown in the score explanation as well", () => {
    const health = accountHealth("acct-004");
    const explained = text(renderToStaticMarkup(createElement(HealthExplanation, { health, previousScore: null })));
    expect(explained).toContain("Since the last QBR: Unknown , no earlier score is recorded.");
  });
});
