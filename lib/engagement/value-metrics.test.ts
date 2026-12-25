import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CostPerOutcomeTable, RecordedTimeSavedTable, TimeSavedTable } from "@/components/engagement/ValueMetricsTables";
import { getAccounts } from "../data";
import { recordedTimeSaved } from "../workflow-governance";
import { getValueMeasurements } from "./data";
import type { TaskObservation, ValueMeasurement } from "./schema";
import { summarizePhase } from "./value";
import { MAX_COST_PER_HOUR, costPerOutcome, formatCostChange, formatEur, formatMinutesSaved, readCostPerHour, valueMetrics } from "./value-metrics";

/** A placeholder: one euro a minute, so that a cost reads like its minutes. Nobody's pay. */
const EURO_A_MINUTE = 60;

const task = (id: string, producing: number | null, extra: Partial<TaskObservation> = {}): TaskObservation => ({
  id,
  startedOn: "2026-05-04",
  status: "accepted",
  activeMinutes: { producing, humanReview: 10, correction: 0 },
  waitingMinutes: null,
  elapsedMinutes: null,
  reworked: false,
  qualityFailure: false,
  ...extra,
});
const phase = (...tasks: TaskObservation[]) => ({
  label: "Test phase",
  periodStart: "2026-05-04",
  periodEnd: "2026-05-31",
  basis: "task_observations" as const,
  tasks,
});
const costOf = (tasks: TaskObservation[], rate: number | null = EURO_A_MINUTE) => costPerOutcome(summarizePhase(phase(...tasks)), rate);

const metrics = (rate: number | null) => valueMetrics(getAccounts(), getValueMeasurements(), rate);
const row = (accountId: string, rate: number | null = EURO_A_MINUTE) =>
  metrics(rate).rows.find((entry) => entry.value.measurement.accountId === accountId)!;
const fixture = () => getValueMeasurements().find((m) => m.accountId === "acct-005") as ValueMeasurement;
const only = (measurement: ValueMeasurement) => valueMetrics([{ id: "acct-005", name: "Account E" }], [measurement], EURO_A_MINUTE).rows[0];

describe("the cost rate", () => {
  it("is Unknown until the reader gives one", () => {
    expect(readCostPerHour(undefined)).toEqual({ eurPerHour: null, ignored: false });
    expect(readCostPerHour(" ")).toEqual({ eurPerHour: null, ignored: false });
  });

  it("reads a plain number, zero included", () => {
    expect(readCostPerHour("60")).toEqual({ eurPerHour: 60, ignored: false });
    expect(readCostPerHour("12.50")).toEqual({ eurPerHour: 12.5, ignored: false });
    expect(readCostPerHour("0")).toEqual({ eurPerHour: 0, ignored: false });
    expect(readCostPerHour(["60", "70"]).eurPerHour).toBe(60);
  });

  it.each(["1,5", "-5", "1e3", "Infinity", "NaN", "12.345", "0x10", "EUR 5", String(MAX_COST_PER_HOUR + 1)])(
    "ignores %j and says so",
    (value) => expect(readCostPerHour(value)).toEqual({ eurPerHour: null, ignored: true }),
  );

  it("is never taken from the assumption recorded for the financial illustration", () => {
    expect(fixture().financialAssumptions).not.toBeNull();
    const { cost } = row("acct-005", null);
    expect([cost.baseline.eur, cost.followUp.eur, cost.changeEur]).toEqual([null, null, null]);
    expect(cost.baseline.reason).toBe("No cost rate given.");
    expect(cost.baseline.minutes).toBe(181);
  });
});

describe("cost per outcome", () => {
  it("spreads the effort of failed attempts over the accepted results", () => {
    // 30 + 30 accepted and 40 abandoned minutes over two results.
    expect(costOf([task("a", 20), task("b", 20), task("c", 30, { status: "abandoned" })])).toEqual({
      minutes: 50, eur: 50, lowerBound: false, reason: null,
    });
  });

  it("is a lower bound while an attempt has no complete time record", () => {
    const cost = costOf([task("a", 20), task("b", null)]);
    expect(cost).toMatchObject({ minutes: 20, eur: 20, lowerBound: true });
    expect(formatEur(cost.eur, cost.lowerBound)).toBe("at least EUR 20.00");
  });

  it("gives the reason for every Unknown", () => {
    expect(costPerOutcome(null, EURO_A_MINUTE).reason).toBe("Not measured.");
    expect(costOf([task("a", 20, { status: "rejected" })])).toMatchObject({ eur: null, reason: "No accepted result to divide by." });
    const bare = task("a", null, { activeMinutes: { producing: null, humanReview: null, correction: null } });
    expect(costOf([bare])).toMatchObject({ minutes: null, eur: null, reason: "No active minutes are recorded." });
    expect(row("acct-002").cost.baseline).toMatchObject({ minutes: null, eur: null });
    expect(row("acct-002").cost.baseline.reason).toContain("Only a median per step");
  });

  it("states cost and change for the two scenarios", () => {
    expect(row("acct-005").cost).toMatchObject({ baseline: { eur: 181 }, followUp: { eur: 92 }, changeEur: -89 });
    expect(row("acct-004").cost).toMatchObject({ baseline: { eur: 238 }, followUp: { eur: 297 }, changeEur: 59 });
  });

  it("says whether the cost rose or fell", () => {
    expect([-89, 59, 0, null].map(formatCostChange)).toEqual(["EUR 89.00 less", "EUR 59.00 more", "no change", "Unknown"]);
  });

  it("states no change between lower bounds or without a follow-up", () => {
    const measured = fixture();
    const partial = only({ ...measured, baseline: phase(task("a", 20), task("b", null)) });
    expect(partial.cost.baseline.eur).toBe(20);
    expect(partial.cost.changeEur).toBeNull();
    const open = only({ ...measured, followUp: null });
    expect(open.cost.changeEur).toBeNull();
    expect(open.minutesSavedPerResult).toBeNull();
  });
});

describe("time saved", () => {
  it("is the change the verdict reads, and negative when a result took longer", () => {
    expect(row("acct-005").minutesSavedPerResult).toBe(77.5);
    expect(row("acct-004").minutesSavedPerResult).toBe(-37.5);
    expect(row("acct-002").minutesSavedPerResult).toBeNull();
  });

  it("never calls extra time saved", () => {
    expect([77.5, -37.5, 0, null].map(formatMinutesSaved)).toEqual(["77.5 min less", "37.5 min more", "no change", "Unknown"]);
  });

  it("names the accounts nobody measured", () => {
    const names = getAccounts().filter((a) => ["acct-001", "acct-003"].includes(a.id)).map((a) => a.name);
    expect(metrics(null).unmeasuredAccounts).toEqual(names);
  });

  it("shows no measurement of an account the viewer does not have", () => {
    expect(valueMetrics([], getValueMeasurements(), EURO_A_MINUTE)).toEqual({ rows: [], unmeasuredAccounts: [] });
  });
});

describe("the tables", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const rowsOf = (html: string) => [...html.matchAll(/<tr>(.*?)<\/tr>/g)].slice(1).map(([, content]) => text(content));

  it("print Unknown and the reason, never EUR 0, without a cost rate", () => {
    const html = renderToStaticMarkup(createElement(CostPerOutcomeTable, { rows: metrics(null).rows }));
    expect(html).not.toMatch(/EUR/);
    for (const line of rowsOf(html)) expect(line).toMatch(/Unknown$/);
    expect(text(html)).toContain("Unknown 181 min per accepted result No cost rate given.");
  });

  it("say so when there is no account to show, as for a signed-out visitor", () => {
    for (const table of [CostPerOutcomeTable, TimeSavedTable]) {
      expect(rowsOf(renderToStaticMarkup(createElement(table, { rows: [] })))).toEqual(["No account with a value measurement."]);
    }
  });

  it("print costs with a rate", () => {
    const lines = rowsOf(renderToStaticMarkup(createElement(CostPerOutcomeTable, { rows: metrics(EURO_A_MINUTE).rows })));
    expect(lines.some((line) => line.includes("EUR 181.00") && line.endsWith("EUR 89.00 less"))).toBe(true);
  });

  it("print the verdict beside the time saved", () => {
    const lines = rowsOf(renderToStaticMarkup(createElement(TimeSavedTable, { rows: metrics(null).rows })));
    expect(lines.some((line) => line.endsWith("167.5 min n = 10 90 min n = 30 77.5 min less Improvement observed"))).toBe(true);
    expect(lines.some((line) => line.endsWith("37.5 min more No improvement observed"))).toBe(true);
    expect(lines.some((line) => line.endsWith("Unknown Unknown Unknown Unknown: evidence incomplete"))).toBe(true);
  });

  it("print the coverage of the time saved that events state", () => {
    const lines = rowsOf(renderToStaticMarkup(createElement(RecordedTimeSavedTable, { rows: recordedTimeSaved() })));
    expect(lines).toContain("micar-authorization 1 of 3 30 min");
    expect(lines).toContain("dora-workbench 0 of 3 Unknown");
  });
});
