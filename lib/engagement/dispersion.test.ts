import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SpreadNote } from "@/components/engagement/SpreadNote";
import { ValuePanel } from "@/components/engagement/ValuePanel";
import { buildCustomerReview } from "./customer-review";
import { getValueMeasurements } from "./data";
import type { PhaseMeasurement, TaskObservation, ValueMeasurement } from "./schema";
import { MIN_SAMPLE, assessValue, median, percentile, spreadOf, spreadText, summarizePhase } from "./value";

const measurement = (id: string): ValueMeasurement => getValueMeasurements().find((m) => m.id === id)!;
const musterstadt = measurement("vm-musterstadt-supplier-review");
const brightmoor = measurement("vm-brightmoor-spa-draft");
const hanseatic = measurement("vm-hanseatic-dpa-review");

const task = (id: string, total: number | null, status: TaskObservation["status"] = "accepted"): TaskObservation => ({
  id,
  startedOn: "2026-05-04",
  status,
  activeMinutes: { producing: total, humanReview: total === null ? null : 0, correction: total === null ? null : 0 },
  waitingMinutes: null,
  elapsedMinutes: null,
  reworked: false,
  qualityFailure: false,
});
const phaseOf = (tasks: TaskObservation[]): PhaseMeasurement => ({
  label: "Test phase",
  periodStart: "2026-05-04",
  periodEnd: "2026-05-31",
  basis: "task_observations",
  tasks,
});
const upTo = (n: number) => Array.from({ length: n }, (_, i) => task(`t${i + 1}`, i + 1));

describe("percentile method", () => {
  it("interpolates linearly at position (n − 1) × p of the sorted values", () => {
    // Position 3 × 0.75 = 2.25: a quarter of the way from the third value to the fourth.
    expect(percentile([10, 20, 30, 40], 0.75)).toBe(32.5);
    expect(percentile([10, 20, 30, 40], 0.25)).toBe(17.5);
    // Position 4 × 0.75 = 3 falls on a value.
    expect(percentile([1, 2, 3, 4, 100], 0.75)).toBe(4);
    expect(percentile([1, 2, 3, 4, 100], 0)).toBe(1);
    expect(percentile([1, 2, 3, 4, 100], 1)).toBe(100);
  });

  it("sorts numerically and leaves the input alone", () => {
    const values = [100, 9, 20, 30];
    expect(percentile(values, 0.75)).toBe(47.5);
    expect(values).toEqual([100, 9, 20, 30]);
  });

  it("agrees with the median at 0.5, for odd and even samples", () => {
    for (const values of [[7], [3, 1], [5, 1, 9], [4, 8, 15, 16, 23, 42]]) {
      expect(percentile(values, 0.5)).toBe(median(values));
    }
  });

  it("has no value for no input and refuses a share outside 0 to 1", () => {
    expect(percentile([], 0.75)).toBeNull();
    expect(() => percentile([1, 2], 75)).toThrow(/0 to 1/);
  });
});

describe("spread of a phase", () => {
  it("matches quartiles and ranges worked out apart from this code", () => {
    // Python: statistics.quantiles(values, n=4, method="inclusive"), min and max.
    const { active, producing, humanReview, correction, elapsed } = summarizePhase(musterstadt.baseline).spread;
    expect(active).toEqual({ n: 10, p25: 143.75, p75: 191.25, min: 135, max: 210 });
    expect(producing).toEqual({ n: 10, p25: 25, p75: 32.5, min: 20, max: 40 });
    expect(humanReview).toEqual({ n: 10, p25: 57.5, p75: 85, min: 50, max: 120 });
    expect(correction).toEqual({ n: 10, p25: 51.25, p75: 72.5, min: 30, max: 115 });
    // One accepted result has no elapsed time, so nine values are left: a range, no quartiles.
    expect(elapsed).toEqual({ n: 9, p25: null, p75: null, min: 250, max: 1260 });
    expect(summarizePhase(brightmoor.followUp!).spread.active).toEqual({ n: 26, p25: 221.25, p75: 302.5, min: 145, max: 425 });
  });

  it("covers accepted results with a complete record only, like the median beside it", () => {
    const summary = summarizePhase(phaseOf([...upTo(10), task("late", null), task("given-up", 999, "abandoned")]));
    expect(summary.spread.active).toEqual({ n: 10, p25: 3.25, p75: 7.75, min: 1, max: 10 });
    expect(summary.spread.active.n).toBe(summary.timedResults);
  });

  it(`gives quartiles from ${MIN_SAMPLE} values and a range from two`, () => {
    expect(spreadOf([])).toEqual({ n: 0, p25: null, p75: null, min: null, max: null });
    expect(spreadOf([5])).toEqual({ n: 1, p25: null, p75: null, min: null, max: null });
    expect(spreadOf([5, 9])).toEqual({ n: 2, p25: null, p75: null, min: 5, max: 9 });
    expect(summarizePhase(phaseOf(upTo(MIN_SAMPLE - 1))).spread.active.p75).toBeNull();
    expect(summarizePhase(phaseOf(upTo(MIN_SAMPLE))).spread.active.p75).toBe(7.75);
  });

  it("is unknown for a component summary, whose sample size alone is recorded", () => {
    const { spread, accepted } = summarizePhase(hanseatic.baseline);
    for (const s of Object.values(spread)) expect(s).toMatchObject({ p25: null, p75: null, min: null, max: null });
    expect(spread.producing.n).toBe(accepted);
    expect(spread.active.n).toBe(0);
  });

  it("does not enter the verdict", () => {
    // Same medians and rates as the scenario, with one accepted follow-up result far out.
    const wide = structuredClone(musterstadt);
    if (wide.followUp?.basis !== "task_observations") throw new Error("expected per-task rows");
    const slowest = wide.followUp.tasks
      .filter((t) => t.status === "accepted")
      .reduce((a, b) => (a.activeMinutes.humanReview! > b.activeMinutes.humanReview! ? a : b));
    slowest.activeMinutes.humanReview = 5000;
    const before = assessValue(musterstadt);
    const after = assessValue(wide);
    expect(after.followUp?.spread.active.max).toBeGreaterThan(before.followUp!.spread.active.max!);
    expect(after.verdict).toBe(before.verdict);
    expect(after.reasons).toEqual(before.reasons);
  });
});

describe("spread in words", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

  it("states n every time and rounds to one decimal", () => {
    expect(spreadText({ n: 10, p25: 143.75, p75: 191.25, min: 135, max: 210 })).toBe("75th percentile 191.3 min, n = 10");
    expect(spreadText({ n: 10, p25: 143.75, p75: 191.25, min: 135, max: 210 }, "full")).toBe(
      "25th to 75th percentile 143.8 to 191.3 min, range 135 to 210 min, n = 10",
    );
  });

  it("says why a small sample has no percentile, and shows its range", () => {
    expect(spreadText({ n: 9, p25: null, p75: null, min: 250, max: 1260 })).toBe("n = 9, too few for a percentile");
    expect(spreadText({ n: 9, p25: null, p75: null, min: 250, max: 1260 }, "full")).toBe(
      "range 250 to 1260 min, n = 9, too few for a percentile",
    );
  });

  it("reads Unknown when only a summary was recorded", () => {
    expect(spreadText({ n: 14, p25: null, p75: null, min: null, max: null })).toBe("spread Unknown, n = 14");
  });

  it("stands beside the medians in the value panel", () => {
    const html = renderToStaticMarkup(createElement(ValuePanel, { value: assessValue(musterstadt) }));
    const shown = text(html);
    expect(shown).toContain("167.5 min 25th to 75th percentile 143.8 to 191.3 min, range 135 to 210 min, n = 10");
    expect(shown).toContain("25 min 75th percentile 32.5 min, n = 10");
    expect(shown).toContain("n = 9, too few for a percentile");
    expect(shown).toContain("No significance test is run");
    // Every phase shows five medians, each with a note: three steps, the total and elapsed time.
    expect(html.match(/data-spread/g)).toHaveLength(10);
  });

  it("prints nothing where no value was recorded", () => {
    expect(renderToStaticMarkup(createElement(SpreadNote, { spread: spreadOf([]) }))).toBe("");
  });

  it("follows the medians in the downloaded customer review", () => {
    const { markdown } = buildCustomerReview("acct-005")!;
    expect(markdown).toContain("**Spread behind the medians**");
    expect(markdown).toContain(
      "active time per accepted result: median 167.5 min, 25th to 75th percentile 143.8 to 191.3 min, range 135 to 210 min, n = 10",
    );
    // The step medians stand nowhere else in the review, so each spread line states its median.
    expect(markdown).toContain("producing: median 25 min, 75th percentile 32.5 min, n = 10");
    expect(markdown).toContain("elapsed time: median 770 min, n = 9, too few for a percentile");
    expect(markdown.indexOf("**Spread behind the medians**")).toBeGreaterThan(markdown.indexOf("**Observed**"));
  });

  it("says in the review that a component summary has no spread", () => {
    expect(buildCustomerReview("acct-002")!.markdown).toMatch(/producing: median \d+ min, spread Unknown, n = 14/);
  });
});
