import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import {
  adoptionCockpitReport,
  benchmarkStatus,
  buildPracticeGroupUsage,
  eligibleUsersOn,
  formatRate as formatShare,
} from "./adoption-cockpit";
import { answerAdoptionInsightsQuestion, buildAdoptionInsightsReport, recommendCapabilities } from "./adoption-insights";
import { accountAttribution, formatAttributed, practiceGroupAttribution } from "./attribution";
import { buildPracticeGroupBenchmark } from "./benchmarking";
import { barEncoding, datumText, describeSeries, layoutBars } from "./charts";
import { commonWeeks, countWindow, describeCounts, formatLag } from "./count-windows";
import { getAccounts, getWorkflowUsage } from "./data";
import { formatRate, latestCompletePeriod, rate, rateChartData, seriesMetrics, sustainedUse } from "./engagement/adoption-trend";
import { checkDeliveryCapacity } from "./engagement/capacity";
import { getEngagement } from "./engagement/data";
import { assessExpansion } from "./engagement/expansion";
import { renewalAid } from "./engagement/renewal";
import type { AdoptionSeries, PhaseMeasurement, TaskObservation, ValueMeasurement } from "./engagement/schema";
import { assessValue, median, percentile, spreadOf, spreadText, summarizePhase, taskActiveMinutes } from "./engagement/value";
import { costPerOutcome, formatCostChange, formatEur, formatMinutesSaved, readCostPerHour, valueMetrics } from "./engagement/value-metrics";
import { summarizeTaskResults } from "./evidence/loop";
import { portfolioCsv } from "./exports/portfolio";
import { alignToLatest, csvCell, practiceGroupUsageCsv, usageWindowWeeks } from "./exports/practice-group-usage";
import { computeHealth } from "./health";
import { explainHealth, scoreChange } from "./health-explain";
import type { WorkflowUsage } from "./schema";
import { accountSeatUse, formatIdle, utilisation } from "./seat-use";
import { newAccount, readCount, readStoredAccount } from "./tracker/edit";
import { recordedTimeSaved, workflowGovernanceSnapshot, type WorkflowEvent } from "./workflow-governance";

/**
 * "Unknown is not zero" (docs/MEASUREMENT_DICTIONARY.md, section 1), checked for every
 * exported function under lib/. Each one is in exactly one of three lists:
 *
 * - GUARDED: it returns or prints a figure. Its entry calls it with empty or all-null input,
 *   where the figure must read null or Unknown, and with input that holds a real zero, where
 *   it must read zero.
 * - EXCEPTIONS: it returns a number for missing input on purpose, with the reason.
 * - NOT_A_MEASURE: it returns no figure of its own, or counts records it was given.
 *
 * A new export is in none of them, so the first test fails until someone decides.
 */

// ---------------------------------------------------------------- the entries

type Figures = Record<string, unknown>;
/** Label → [actual, expected]. */
type Zeros = Record<string, [actual: unknown, expected: unknown]>;

interface Guard {
  measure: unknown;
  name: string;
  unknown: () => { figures: Figures; calls: number };
  zero: () => { figures: Zeros; calls: number };
}

function guard<A extends unknown[], R>(
  measure: (...args: A) => R,
  cases: {
    /** Figures for empty or all-null input. Each must read null or Unknown. */
    unknown: (measure: (...args: A) => R) => Figures;
    /** The same kind of figure where the input holds a real zero. */
    zero: (measure: (...args: A) => R) => Zeros;
  },
): Guard {
  const run = <T>(collect: (measure: (...args: A) => R) => T) => {
    let calls = 0;
    const figures = collect((...args) => {
      calls += 1;
      return measure(...args);
    });
    return { figures, calls };
  };
  return { measure, name: measure.name, unknown: () => run(cases.unknown), zero: () => run(cases.zero) };
}

/** An empty CSV cell is how a file says Unknown; anything else is returned as it is. */
const cell = (value: string | undefined) => (value === "" ? null : value);
/** A sentence that says Unknown, or the sentence itself when it does not. */
const says = (text: string, phrase = /unknown|not captured/i) => (phrase.test(text) ? "Unknown" : text);
const csvRow = (csv: string, row = 1) => csv.trimEnd().split("\r\n")[row].split(",");

/** Every path in a value that holds the number 0. */
function zeroPaths(value: unknown, path = ""): string[] {
  if (value === 0) return [path];
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, item]) => zeroPaths(item, path ? `${path}.${key}` : key));
}

const account = getAccounts().find((a) => a.id === "acct-004")!;
const engagement = getEngagement("acct-004")!;
const workflow = getWorkflowUsage()[0];
const report = adoptionCockpitReport();
const group = account.practiceGroups[0];

const idleWorkflow: WorkflowUsage = { ...workflow, runs: 0, activeUsers: 4, draftOutputs: 5, verifiedOutputs: 0, blockedOutputs: 0 };
const nobody: WorkflowUsage = { ...workflow, activeUsers: 0, draftOutputs: 0, verifiedOutputs: 0, blockedOutputs: 0 };

const attempt = (id: string, values: number | null, status: TaskObservation["status"] = "accepted"): TaskObservation => ({
  id,
  startedOn: "2026-07-01",
  status,
  activeMinutes: { producing: values, humanReview: values, correction: values },
  waitingMinutes: values,
  elapsedMinutes: values,
  reworked: values === null ? null : false,
  qualityFailure: values === null ? null : false,
});
const phase = (tasks: TaskObservation[]): PhaseMeasurement => ({
  label: "Phase",
  periodStart: "2026-07-01",
  periodEnd: "2026-07-28",
  basis: "task_observations",
  tasks,
});
const measurement = (tasks: TaskObservation[]): ValueMeasurement => ({
  id: "val-x",
  accountId: "acct-x",
  workflowId: "wf-x",
  workflowName: "Workflow",
  practiceGroup: "Corporate",
  acceptableResultDefinition: "Accepted by the responsible lawyer.",
  measurementMethod: "Task log.",
  preToolEstimate: null,
  baseline: phase(tasks),
  followUp: phase(tasks),
  concurrentChanges: [],
  comparisonGroup: null,
  financialAssumptions: null,
  synthetic: true,
});
const series = (count: number | null): AdoptionSeries => ({
  id: "ser-x",
  accountId: "acct-x",
  workflowId: "wf-x",
  workflowName: "Workflow",
  practiceGroup: "Corporate",
  trainingCohort: null,
  dataNotes: [],
  periods: ["2026-05-04", "2026-06-01", "2026-06-29"].map((start, i) => ({
    start,
    end: ["2026-05-31", "2026-06-28", "2026-07-26"][i],
    phase: "baseline" as const,
    licensedUsers: count === null ? null : 12,
    eligibleUsers: count === null ? null : 10,
    activeUsers: count,
    repeatUsers: count,
    cohortActiveUsers: count,
    workflowsStarted: count === null ? null : 10,
    workflowsCompleted: count,
  })),
  synthetic: true,
});
const event = (patch: Partial<WorkflowEvent>): WorkflowEvent => ({
  schema: "legal-workflow.event.v1",
  id: "evt-x",
  appId: "app",
  featureId: "feature",
  eventType: "workflow_started",
  status: "running",
  occurredAt: "2026-07-13T00:00:00Z",
  synthetic: true,
  ...patch,
} as WorkflowEvent);
const expansionInput = {
  account,
  engagement: { ...engagement, demand: { status: "not_recorded" as const, evidence: null, recordedOn: null } },
  blockers: [],
  value: null,
  sustained: null,
  capacity: { status: "unknown" as const, detail: "", missing: [] },
  feedback: { sharedWithProduct: 0, total: 0 },
};
const storedAccount = {
  ...account,
  id: "acct-0b0a1c52-3f55-4a0c-9d53-0f8a2c3e4d5f",
  practiceGroups: [{ ...group, queriesPerWeek: 0 }],
  personas: [{ role: "Associate" as const, count: account.seats, adoptionRate: 0 }],
  previousHealthScore: 0,
};
const created = (activeUsers: number) =>
  ({ id: storedAccount.id, name: "Account F", type: "law_firm", seats: 12, activeUsers, renewalDate: "2027-06-01" }) as const;

const GUARDED: Guard[] = [
  // health
  guard(explainHealth, {
    unknown: (f) => {
      const e = f(computeHealth({ seats: 10, activeUsers: 5, weeklyActiveUsers: [5, 5], openBlockers: [] }), null);
      return { points: e.components[2].points, maxPoints: e.components[2].maxPoints, change: e.change };
    },
    zero: (f) => {
      const health = computeHealth({
        seats: 10, activeUsers: 0, weeklyActiveUsers: [5, 5], openBlockers: [], draftOutputs: 8, verifiedOutputs: 0,
      });
      const e = f(health, health.score);
      return { use: [e.components[0].points, 0], reviewed: [e.components[2].points, 0], change: [e.change?.delta, 0] };
    },
  }),
  guard(scoreChange, {
    unknown: (f) => ({ notStored: f(67, null), notGiven: f(67, undefined) }),
    zero: (f) => ({ unchanged: [f(67, 67)?.delta, 0], fromZero: [f(67, 0)?.previous, 0] }),
  }),

  // cockpit and insights
  guard(formatShare, {
    unknown: (f) => ({ rate: f(null) }),
    zero: (f) => ({ rate: [f(0), "0%"] }),
  }),
  guard(benchmarkStatus, {
    unknown: (f) => ({ noFirmValue: f(null, 5), zeroMedian: f(4, 0), zeroMedianLowerIsBetter: f(4, 0, false) }),
    zero: (f) => ({ higherIsBetter: [f(0, 5), "behind"], lowerIsBetter: [f(0, 5, false), "ahead"] }),
  }),
  guard(buildPracticeGroupUsage, {
    unknown: (f) => ({ perUser: f([nobody])[0].dailyUsageAmongLicensedUsers }),
    zero: (f) => ({ perUser: [f([idleWorkflow])[0].dailyUsageAmongLicensedUsers, 0], none: [f([]).length, 0] }),
  }),
  guard(eligibleUsersOn, {
    unknown: (f) => ({ noWorkflow: f([], "Prompt library") }),
    zero: (f) => ({ nobodyActive: [f([{ ...nobody, lastReleaseEnabled: "Prompt library" }], "Prompt library"), 0] }),
  }),
  guard(answerAdoptionInsightsQuestion, {
    unknown: (f) => {
      const release = { ...report.releaseActions[0], status: "pilot" as const, eligibleUsers: null };
      return {
        verification: f({ ...report, verificationRate: null }, "What is the verification rate?").evidence[0].value,
        eligible: says(f({ ...report, releaseActions: [release] }, "Which release is ready?").evidence[0].value),
      };
    },
    zero: (f) => ({
      verification: [f({ ...report, verificationRate: 0 }, "What is the verification rate?").evidence[0].value, "0%"],
    }),
  }),
  guard(recommendCapabilities, {
    unknown: (f) => {
      const release = { ...report.releaseActions[0], status: "pilot" as const, eligibleUsers: null };
      const benchmark = { ...report.benchmarks[0], status: "behind" as const, firmValue: null };
      const [first, second] = f({ ...report, releaseActions: [release], benchmarks: [benchmark] });
      return { audience: says(first.audience), firm: says(second.evidence[0]) };
    },
    zero: (f) => {
      const benchmark = { ...report.benchmarks[0], status: "behind" as const, firmValue: 0 };
      return { firm: [f({ ...report, releaseActions: [], benchmarks: [benchmark] })[0].evidence[0], "Firm: 0"] };
    },
  }),
  guard(buildAdoptionInsightsReport, {
    unknown: (f) => ({ takeaway: says(f({ ...report, verificationRate: null }).sections[0].takeaway) }),
    zero: (f) => ({
      takeaway: [f({ ...report, verificationRate: 0 }).sections[0].takeaway.includes("a 0% verification rate"), true],
    }),
  }),
  guard(workflowGovernanceSnapshot, {
    unknown: (f) => {
      const empty = f([]);
      const bare = f([event({ eventType: "approved", status: "approved" }), event({ eventType: "share_created", status: "active" })]);
      return {
        completion: empty.workflowAnalytics.completionRatePercent,
        timeSavedNoEvents: empty.workflowAnalytics.timeSavedMinutes,
        timeSavedNotRecorded: bare.workflowAnalytics.timeSavedMinutes,
        firstReview: empty.collaborationMetrics.timeToFirstReviewMinutes,
        approval: bare.collaborationMetrics.timeToApprovalMinutes,
        comments: empty.collaborationMetrics.commentResolutionMinutes,
        reopened: empty.collaborationMetrics.reopenRatePercent,
        reviewers: empty.collaborationMetrics.reviewerCoveragePercent,
        resourcesNotRecorded: bare.permissionGovernance.resourcesAcrossShares,
      };
    },
    zero: (f) => {
      const s = f([
        event({ workflowRunId: "run-1", timeSavedMs: 0 }),
        event({ eventType: "review_started", status: "review_required", durationMs: 0 }),
        event({ eventType: "approved", status: "approved", durationMs: 0 }),
        event({ eventType: "comment_resolved", status: "resolved", durationMs: 0 }),
        event({ eventType: "share_created", status: "active", resourceCount: 0 }),
      ]);
      return {
        completion: [s.workflowAnalytics.completionRatePercent, 0],
        timeSaved: [s.workflowAnalytics.timeSavedMinutes, 0],
        firstReview: [s.collaborationMetrics.timeToFirstReviewMinutes, 0],
        approval: [s.collaborationMetrics.timeToApprovalMinutes, 0],
        comments: [s.collaborationMetrics.commentResolutionMinutes, 0],
        reopened: [s.collaborationMetrics.reopenRatePercent, 0],
        reviewers: [s.collaborationMetrics.reviewerCoveragePercent, 0],
        resources: [s.permissionGovernance.resourcesAcrossShares, 0],
        // Without events nothing was measured, but the number of events is known: none.
        countsOfRecords: [
          zeroPaths(f([])).sort(),
          [
            "collaborationMetrics.lockContention",
            "collaborationMetrics.sourceVerifications",
            "permissionGovernance.activeShares",
            "permissionGovernance.expiredShares",
            "permissionGovernance.guestShares",
            "permissionGovernance.overdueAccessReviews",
            "permissionGovernance.resourcesAcrossShares",
            "permissionGovernance.revokedShares",
            "workflowAnalytics.approvals",
            "workflowAnalytics.apps",
            "workflowAnalytics.blockedEvents",
            "workflowAnalytics.events",
            "workflowAnalytics.workflowStarts",
          ],
        ],
      };
    },
  }),

  // benchmarks, seats, windows, charts
  guard(buildPracticeGroupBenchmark, {
    unknown: (f) => {
      const empty = f({ usage: [], trends: [], attribution: {} });
      const [row] = f({ usage: buildPracticeGroupUsage([{ ...nobody, activeUsers: 20 }]), trends: [], attribution: {} }).rows;
      return { ...empty.internalMedian, verified: row.verifiedShare, trend: row.trendDelta, band: row.band };
    },
    zero: (f) => {
      const usage = buildPracticeGroupUsage([{ ...idleWorkflow, activeUsers: 20 }]);
      const [row] = f({ usage, trends: [{ practiceGroup: workflow.practiceGroup, weeklyActiveUsers: [5, 5] }], attribution: {} }).rows;
      return { runs: [row.workflowRuns, 0], verified: [row.verifiedShare, 0], trend: [row.trendDelta, 0] };
    },
  }),
  guard(accountAttribution, {
    unknown: (f) => {
      const { attribution, groups } = f({ ...account, seats: 0, practiceGroups: [] }, [{ ...workflow, accountId: account.id }]);
      return {
        attributed: attribution.attributedSeats, seats: attribution.seats, share: attribution.share,
        groupSeats: groups[0].seats, groupActive: groups[0].activeUsers,
        noWorkflow: f(account, []).groups[0].workflowActiveUsers,
      };
    },
    zero: (f) => {
      const { attribution, groups } = f(account, []);
      const idle = f(account, [{ ...nobody, accountId: account.id, practiceGroup: group.name }]).groups[0];
      return { attributed: [attribution.attributedSeats, 0], share: [attribution.share, 0], workflows: [groups[0].workflows, 0], users: [idle.workflowActiveUsers, 0] };
    },
  }),
  guard(practiceGroupAttribution, {
    unknown: (f) => {
      const { attributedSeats, seats, share } = f("Corporate", [], getWorkflowUsage());
      return { attributedSeats, seats, share };
    },
    zero: (f) => ({ share: [f("Finance", getAccounts(), getWorkflowUsage()).share, 0] }),
  }),
  guard(formatAttributed, {
    unknown: (f) => ({ text: says(f(practiceGroupAttribution("Corporate", [], []))) }),
    zero: (f) => ({ text: [f(practiceGroupAttribution("Finance", getAccounts(), [])), "Attributed: 0 of 22 seats"] }),
  }),
  guard(utilisation, {
    unknown: (f) => ({ noSeats: f(0, 0) }),
    zero: (f) => ({ nobodyActive: [f(0, 12), 0] }),
  }),
  guard(accountSeatUse, {
    unknown: (f) => {
      const { account: use } = f({ ...account, activeUsers: account.seats + 1 });
      return { idle: use.idleLatest, neverUsed: use.neverUsed, lapsed: use.lapsed };
    },
    zero: (f) => ({ idle: [f({ ...account, activeUsers: account.seats }).account.idleLatest, 0] }),
  }),
  guard(formatIdle, {
    unknown: (f) => ({ idle: f(null, 40) }),
    zero: (f) => ({ idle: [f(0, 40), "0 of 40 seats"] }),
  }),
  guard(countWindow, {
    unknown: (f) => {
      const w = f("weekly_series", { asOf: "2026-07-31", weeks: null });
      return { window: w.window, lag: w.lagDays, undated: f("not_dated", { asOf: "2026-07-31", weeks: 5 }).window };
    },
    zero: (f) => ({ window: [f("weekly_series", { asOf: "2026-07-31", weeks: 0 }).window, "0 weeks ending 31 Jul 2026, oldest first"] }),
  }),
  guard(formatLag, {
    unknown: (f) => ({ lag: says(f(null)) }),
    zero: (f) => ({ lag: [f(0), "lag 0 days"] }),
  }),
  guard(describeCounts, {
    unknown: (f) => ({ window: says(f([{ label: "Outputs", source: "not_dated" }], { asOf: "2026-07-31", weeks: null }), /window not captured/) }),
    zero: (f) => ({ nothingToDescribe: [f([], { asOf: "2026-07-31", weeks: null }), ""] }),
  }),
  guard(commonWeeks, {
    unknown: (f) => ({ noSeries: f([]), differentLengths: f([[1, 2], [1, 2, 3]]) }),
    zero: (f) => ({ emptySeries: [f([[], []]), 0] }),
  }),
  guard(datumText, {
    unknown: (f) => ({ value: f({ label: "a", value: null }) }),
    zero: (f) => ({ value: [f({ label: "a", value: 0 }), "0"] }),
  }),
  guard(layoutBars, {
    unknown: (f) => ({ kind: f([{ label: "a", value: null }], { width: 10, height: 10 })[0].kind }),
    zero: (f) => ({ kind: [f([{ label: "a", value: 0 }], { width: 10, height: 10 })[0].kind, "zero"] }),
  }),
  guard(barEncoding, {
    unknown: (f) => ({ stroke: f({ kind: "unknown", incomplete: false }).stroke }),
    zero: (f) => ({ dashed: [f({ kind: "zero", incomplete: false }).dashed, false] }),
  }),
  guard(describeSeries, {
    unknown: (f) => ({ text: says(f([{ label: "a", value: null }])) }),
    zero: (f) => ({ text: [f([{ label: "a", value: 0 }]), "a: 0."] }),
  }),

  // exports
  guard(csvCell, {
    unknown: (f) => ({ nothing: cell(f(null)), missing: cell(f(undefined)) }),
    zero: (f) => ({ number: [f(0), "0"] }),
  }),
  guard(usageWindowWeeks, {
    unknown: (f) => ({ noGroups: f({ ...account, practiceGroups: [] }) }),
    // The schema asks for two weeks at least, so a real window is never 0. A flat series is still counted.
    zero: (f) => ({ allZeroSeries: [f({ ...account, practiceGroups: [{ ...group, weeklyActiveUsers: [0, 0] }] }), 2] }),
  }),
  guard(alignToLatest, {
    unknown: (f) => Object.fromEntries(f([], 2).map((value, week) => [week, value])),
    zero: (f) => ({ weeks: [f([0, 0], 2), [0, 0]] }),
  }),
  guard(practiceGroupUsageCsv, {
    unknown: (f) => {
      const seatless = { ...group, seats: 0, activeUsers: 0, queriesPerWeek: null };
      const row = csvRow(f({ ...account, practiceGroups: [seatless] }, "2026-07-31").csv);
      const empty = f({ ...account, practiceGroups: [] }, "2026-07-31");
      return { utilisation: cell(row[6]), queries: cell(row[7]), weeks: empty.weeks, window: says(empty.window) };
    },
    zero: (f) => {
      const quiet = { ...group, activeUsers: 0, queriesPerWeek: 0 };
      const row = csvRow(f({ ...account, practiceGroups: [quiet] }, "2026-07-31").csv);
      return { utilisation: [row[6], "0.0000"], queries: [row[7], "0"] };
    },
  }),
  guard(portfolioCsv, {
    unknown: (f) => {
      const row = csvRow(f([{ ...account, seats: 0, activeUsers: 0 }], () => computeHealth({
        seats: 0, activeUsers: 0, weeklyActiveUsers: [0, 0], openBlockers: [],
      }), "2026-07-31"));
      return { utilisation: cell(row[5]), lag: cell(row[10]) };
    },
    zero: (f) => {
      const health = computeHealth({ seats: 60, activeUsers: 0, weeklyActiveUsers: [0, 0], openBlockers: [] });
      return { utilisation: [csvRow(f([{ ...account, activeUsers: 0 }], () => health, "2026-07-31"))[5], "0.0000"] };
    },
  }),

  // adoption over time
  guard(rate, {
    unknown: (f) => ({
      noNumerator: f(null, 10).value, noDenominator: f(3, null).value, zeroDenominator: f(0, 0).value,
    }),
    zero: (f) => ({ nobody: [f(0, 10).value, 0] }),
  }),
  guard(formatRate, {
    unknown: (f) => ({ rate: f(rate(null, null)) }),
    zero: (f) => ({ rate: [f(rate(0, 10)), "0 of 10 (0%)"] }),
  }),
  guard(seriesMetrics, {
    unknown: (f) => {
      const [p] = f(series(null), "2026-07-31").periods;
      return {
        use: p.licenceUtilisation.value, activation: p.activation.value, repeat: p.repeatUse.value,
        completion: p.completion.value, dropOff: p.dropOffAfterTraining.value, licensed: p.licensedUsers,
      };
    },
    zero: (f) => {
      const [p] = f(series(0), "2026-07-31").periods;
      return { activation: [p.activation.value, 0], repeat: [p.repeatUse.value, 0], completion: [p.completion.value, 0] };
    },
  }),
  guard(latestCompletePeriod, {
    unknown: (f) => ({ noPeriods: f({ series: series(null), asOf: "2026-07-31", periods: [], unknownCells: 0 }) ?? null }),
    zero: (f) => ({ activeUsers: [f(seriesMetrics(series(0), "2026-07-31"))?.activeUsers, 0] }),
  }),
  guard(sustainedUse, {
    unknown: (f) => ({
      notCaptured: f(seriesMetrics(series(null), "2026-07-31")).status,
      noPeriods: f({ series: series(null), asOf: "2026-07-31", periods: [], unknownCells: 0 }).status,
    }),
    zero: (f) => ({ nobody: [f(seriesMetrics(series(0), "2026-07-31")).status, "not_met"] }),
  }),
  guard(rateChartData, {
    unknown: (f) => ({ bar: f(seriesMetrics(series(null), "2026-07-31"), "repeatUse")[0].value }),
    zero: (f) => ({ bar: [f(seriesMetrics(series(0), "2026-07-31"), "repeatUse")[0].value, 0] }),
  }),

  // value
  guard(median, {
    unknown: (f) => ({ empty: f([]) }),
    zero: (f) => ({ zeros: [f([0, 0]), 0] }),
  }),
  guard(percentile, {
    unknown: (f) => ({ empty: f([], 0.75) }),
    zero: (f) => ({ zeros: [f([0, 0], 0.75), 0] }),
  }),
  guard(spreadOf, {
    unknown: (f) => {
      const { p25, p75, min, max } = f([]);
      return { p25, p75, min, max };
    },
    zero: (f) => ({
      zeros: [f(Array(10).fill(0)), { n: 10, p25: 0, p75: 0, min: 0, max: 0 }],
      noValues: [f([]).n, 0],
    }),
  }),
  guard(spreadText, {
    unknown: (f) => ({ spread: says(f({ n: 14, p25: null, p75: null, min: null, max: null })) }),
    zero: (f) => ({ spread: [f({ n: 10, p25: 0, p75: 0, min: 0, max: 0 }), "75th percentile 0 min, n = 10"] }),
  }),
  guard(taskActiveMinutes, {
    unknown: (f) => ({ total: f(attempt("t1", null)) }),
    zero: (f) => ({ total: [f(attempt("t1", 0)), 0] }),
  }),
  guard(summarizePhase, {
    unknown: (f) => {
      const figures = (p: ReturnType<typeof f>) => ({
        median: p.medianActiveMinutes, producing: p.componentMedians.producing, review: p.componentMedians.humanReview,
        correction: p.componentMedians.correction, waiting: p.medianWaitingMinutes, elapsed: p.medianElapsedMinutes,
        perResult: p.activeMinutesPerAcceptedResult, failures: p.qualityFailures, failureRate: p.qualityFailureRate,
        reworked: p.reworkedResults, reworkRate: p.reworkRate,
      });
      const empty = f(phase([]));
      const nulls = f(phase([attempt("t1", null), attempt("t2", null)]));
      const prefix = (name: string, all: Figures) => Object.fromEntries(Object.entries(all).map(([k, v]) => [`${name}.${k}`, v]));
      return { ...prefix("empty", figures(empty)), "empty.acceptance": empty.acceptanceRate, ...prefix("nulls", figures(nulls)) };
    },
    zero: (f) => {
      const p = f(phase([attempt("t1", 0), attempt("t2", 0)]));
      return {
        median: [p.medianActiveMinutes, 0], elapsed: [p.medianElapsedMinutes, 0], perResult: [p.activeMinutesPerAcceptedResult, 0],
        failures: [p.qualityFailures, 0], failureRate: [p.qualityFailureRate, 0], reworkRate: [p.reworkRate, 0],
        noneAccepted: [f(phase([attempt("t1", 5, "abandoned")])).acceptanceRate, 0],
        // An empty phase has no figures, but the number of attempts is known: none.
        countsOfRecords: [
          zeroPaths(f(phase([]))).sort(),
          ["abandoned", "accepted", "attempts", "attemptsTimed", "duplicatesIgnored", "elapsedKnown", "qualityChecked", "rejected", "reworkKnown",
            "spread.active.n", "spread.correction.n", "spread.elapsed.n", "spread.humanReview.n", "spread.producing.n", "timedResults"],
        ],
      };
    },
  }),
  guard(assessValue, {
    unknown: (f) => {
      const empty = f(measurement([]));
      return {
        change: empty.observedChangeMinutes, ratio: empty.observedChangeRatio, productivity: empty.productivity,
        quality: empty.quality, verdict: empty.verdict, financial: empty.financial.annualValueEur,
      };
    },
    zero: (f) => ({ change: [f(measurement([attempt("t1", 5)])).observedChangeMinutes, 0] }),
  }),

  guard(readCostPerHour, {
    unknown: (f) => ({ notGiven: f(undefined).eurPerHour, empty: f("").eurPerHour, unreadable: f("about 5").eurPerHour }),
    zero: (f) => ({ rate: [f("0").eurPerHour, 0] }),
  }),
  guard(costPerOutcome, {
    unknown: (f) => {
      const timed = summarizePhase(phase([attempt("t1", 5)]));
      const nulls = f(summarizePhase(phase([attempt("t1", null)])), 60);
      const failed = f(summarizePhase(phase([attempt("t1", 5, "abandoned")])), 60);
      return {
        noPhase: f(null, 60).eur, noAttempts: f(summarizePhase(phase([])), 60).eur, noRate: f(timed, null).eur,
        noMinutes: nulls.minutes, noMinutesCost: nulls.eur, nothingAccepted: failed.minutes, nothingAcceptedCost: failed.eur,
      };
    },
    zero: (f) => {
      const none = f(summarizePhase(phase([attempt("t1", 0)])), 60);
      return { minutes: [none.minutes, 0], cost: [none.eur, 0], freeHour: [f(summarizePhase(phase([attempt("t1", 5)])), 0).eur, 0] };
    },
  }),
  guard(valueMetrics, {
    unknown: (f) => {
      const x = [{ id: "acct-x", name: "Account X" }];
      const [empty] = f(x, [measurement([])], 60).rows;
      const [noRate] = f(x, [measurement([attempt("t1", 5)])], null).rows;
      return { saved: empty.minutesSavedPerResult, change: empty.cost.changeEur, changeWithoutRate: noRate.cost.changeEur };
    },
    zero: (f) => {
      const [same] = f([{ id: "acct-x", name: "Account X" }], [measurement([attempt("t1", 5)])], 60).rows;
      return { saved: [same.minutesSavedPerResult, 0], change: [same.cost.changeEur, 0] };
    },
  }),
  guard(formatMinutesSaved, {
    unknown: (f) => ({ saved: f(null) }),
    zero: (f) => ({ saved: [f(0), "no change"] }),
  }),
  guard(formatEur, {
    unknown: (f) => ({ cost: f(null), lowerBound: f(null, true) }),
    zero: (f) => ({ cost: [f(0), "EUR 0.00"] }),
  }),
  guard(formatCostChange, {
    unknown: (f) => ({ change: f(null) }),
    zero: (f) => ({ change: [f(0), "no change"] }),
  }),
  guard(recordedTimeSaved, {
    unknown: (f) => ({ notRecorded: f([event({})])[0].minutes }),
    zero: (f) => ({ saved: [f([event({ timeSavedMs: 0 })])[0].minutes, 0], recorded: [f([event({})])[0].recorded, 0] }),
  }),

  // decisions: missing evidence is unknown, never met and never adverse
  guard(assessExpansion, {
    unknown: (f) => {
      const status = Object.fromEntries(f(expansionInput).criteria.map((c) => [c.key, c.status]));
      return {
        value: status.demonstrated_workflow_value, sustained: status.sustained_use,
        demand: status.customer_demand, capacity: status.delivery_capacity,
      };
    },
    zero: (f) => ({ blockers: [f(expansionInput).criteria.find((c) => c.key === "unresolved_blockers")?.status, "met"] }),
  }),
  guard(checkDeliveryCapacity, {
    unknown: (f) => ({ noScope: f({ ...engagement, expansionCase: null }, [], []).status, noLead: f(engagement, [], []).status }),
    zero: (f) => {
      const lead = engagement.assignments.find((a) => a.role === "lead")!;
      const specialist = { id: lead.specialistId, label: "Specialist", weeklyCapacityHours: 0 } as Parameters<typeof f>[2][number];
      const noHours = { ...engagement.expansionCase!, additionalDeliveryHoursPerWeek: 0 };
      return { noHoursNeeded: [f({ ...engagement, expansionCase: noHours }, [], [specialist]).status, "met"] };
    },
  }),
  guard(renewalAid, {
    unknown: (f) => {
      const bearing = Object.fromEntries(
        f({
          account: { ...account, weeklyActiveUsers: [] },
          engagement: { ...engagement, sponsor: { status: "not_recorded", evidence: null, recordedOn: null } },
          blockers: [], value: null, overdueCommitments: 0,
        }).signals.map((s) => [s.label, s.bearing]),
      );
      return { use: bearing["Weekly active users"], sponsor: bearing.Sponsor, value: bearing["Workflow value"] };
    },
    zero: (f) => {
      const [use] = f({
        account: { ...account, weeklyActiveUsers: [4, 0] }, engagement, blockers: [], value: null, overdueCommitments: 0,
      }).signals;
      return { use: [use.bearing, "adverse"] };
    },
  }),
  guard(summarizeTaskResults, {
    unknown: (f) => ({ median: f([]).medianMinutesToAcceptable }),
    zero: (f) => ({
      median: [
        f([{ taskPackId: "p", completion: "completed_unaided", acceptable: true, assistanceCount: 0, interpretationErrors: 0, trustConcerns: 0, minutesToAcceptable: 0 } as Parameters<typeof f>[0][number]])
          .medianMinutesToAcceptable,
        0,
      ],
    }),
  }),

  // records a signed-in viewer creates: a value the form does not ask for is not captured
  guard(newAccount, {
    unknown: (f) => {
      const a = f(created(3));
      return { practiceGroup: a.practiceGroups[0] ?? null, previousScore: a.previousHealthScore, personas: a.personas[0] ?? null };
    },
    zero: (f) => ({ activeUsers: [f(created(0)).activeUsers, 0] }),
  }),
  guard(readStoredAccount, {
    unknown: (f) => {
      const a = f(storedAccount);
      return { practiceGroup: a.practiceGroups[0] ?? null, previousScore: a.previousHealthScore, personas: a.personas[0] ?? null };
    },
    zero: (f) => {
      // A bundled sample account states its figures, so a zero there is a real zero.
      const sample = f({ ...storedAccount, id: "acct-004" });
      return { queries: [sample.practiceGroups[0].queriesPerWeek, 0], previousScore: [sample.previousHealthScore, 0] };
    },
  }),
  guard(readCount, {
    unknown: (f) => ({ empty: f("", 0, 10), words: f("none", 0, 10) }),
    zero: (f) => ({ zero: [f("0", 0, 10), 0] }),
  }),
];

/** Numbers returned for missing input on purpose. */
const EXCEPTIONS: Record<string, string> = {
  "health.ts#computeHealth":
    "Zero seats count as zero licence use, an empty weekly series as a flat trend and an omitted verified count as none verified. This is the arithmetic of the published formula, so a change needs a new HEALTH_FORMULA_VERSION. Reviewed output without drafts is null.",
  "aggregate.ts#accountHealth": "Applies computeHealth to one account, with the same exception.",
};

/** Functions without a figure of their own, by module, with the reason. */
const NOT_A_MEASURE: Record<string, { reason: string; exports: string[] }> = {
  "actions.ts": { reason: "Chooses the next play as text.", exports: ["recommendAction"] },
  "adoption-cockpit.ts": {
    reason: "Compose the guarded parts of the report. Without accounts or workflows their totals count records: none.",
    exports: ["adoptionCockpitReport", "renderAdoptionCockpitMarkdown"],
  },
  "adoption-insights.ts": { reason: "Composes the guarded answers.", exports: ["adoptionInsightsSnapshot"] },
  "benchmarking.ts": { reason: "Decides whether a group is shown.", exports: ["isSuppressed"] },
  "build-info.ts": { reason: "Labels the build.", exports: ["buildStamp"] },
  "data.ts": {
    reason: "Returns the records as stored.",
    exports: ["getAccounts", "getBenchmarkRows", "getBlockers", "getFeedback", "getWorkflowUsage"],
  },
  "db.ts": { reason: "Runs a query.", exports: ["sql"] },
  "engagement/as-of.ts": { reason: "Dates that are always given.", exports: ["isIsoDate", "resolveAsOf", "daysBetween", "formatDate"] },
  "engagement/attention-order.ts": { reason: "Orders accounts by recorded reasons.", exports: ["compareAttention"] },
  "engagement/capacity.ts": {
    reason: "Add up required fields of recorded engagements; without assignments no hours are planned.",
    exports: ["assessComplexity", "plannedHours"],
  },
  "engagement/customer-review.ts": {
    reason: "Compose the guarded parts of the review.",
    exports: ["buildCustomerReview", "renderCustomerReviewMarkdown"],
  },
  "engagement/data.ts": {
    reason: "Returns the records as stored.",
    exports: ["getAdoptionSeries", "getEngagements", "getInterventions", "getTeam", "getValueMeasurements", "getEngagement", "specialistLabel"],
  },
  "engagement/expansion.ts": {
    reason: "Apply the decision rule to criteria that are already met, not met or unknown.",
    exports: ["decideRecommendation", "expansionEvidenceFor", "accountExpansion"],
  },
  "engagement/interventions.ts": {
    reason: "Read the stage and result of a record, or count records.",
    exports: ["interventionStage", "successStatus", "isSuccessEstablished", "outcomeStatement", "followUpStatus", "validateIntervention", "summarizeInterventions"],
  },
  "engagement/manager.ts": {
    reason: "List and count commitments, escalations and planned hours that are required fields.",
    exports: ["overdueCommitments", "openEscalations", "accountAttention", "specialistWorkloads", "teamCapacity"],
  },
  "engagement/renewal.ts": { reason: "Applies renewalAid to one account.", exports: ["accountRenewalAid"] },
  "evidence/backlog.ts": { reason: "Renders text.", exports: ["evidenceSummary", "renderEvidenceBacklogMarkdown"] },
  "evidence/data.ts": { reason: "Returns the records as stored.", exports: ["getEvidenceStore", "practitionerEvidence"] },
  "evidence/loop.ts": {
    reason: "Validate, link and count change records.",
    exports: ["outcomeStatus", "validateStore", "viewChange", "viewChanges", "summarizeLoop", "changesForFeedbackItem", "changesForAccount"],
  },
  "evidence/private-boundary.ts": {
    reason: "Checks what may be public.",
    exports: ["identifierIssues", "publicBoundaryIssues", "assertPublicStore", "parseDenylist", "denylistPattern", "denylistIssues", "needsDenylist", "importIssues"],
  },
  "feedback-themes.ts": { reason: "Count feedback items against counted accounts and roles.", exports: ["summarizeThemes", "formatCount"] },
  "health-explain.ts": { reason: "Labels the formula version.", exports: ["formulaLabel"] },
  "list-filters.ts": {
    reason: "Read filters from the address.",
    exports: ["filterFields", "parseListFilter", "matchesBlocker", "matchesFeedback", "matchesIntervention", "listHref", "describeFilter"],
  },
  "portfolio-filter.ts": { reason: "Select accounts and build a link.", exports: ["filterAccounts", "portfolioCsvHref"] },
  "portfolio.ts": { reason: "Counts accounts and blockers that are recorded.", exports: ["portfolioSummary"] },
  "tracker/context.ts": { reason: "Carry the viewer's records.", exports: ["currentRecords", "runWithRecords"] },
  "tracker/csrf.ts": { reason: "Check a request.", exports: ["sameOriginWrite", "safeReturnPath", "withNotice"] },
  "tracker/edit.ts": {
    reason: "Read one form field or apply given values to a record.",
    exports: ["readLabel", "readDate", "withUsage", "accountType", "newBlocker", "blockerCategory", "severity", "blockerStatus", "feedbackStatus", "productArea", "personaRole", "newFeedback"],
  },
  "tracker/page-session.ts": { reason: "Load the viewer's records.", exports: ["loadViewerSession", "withViewerPortfolio"] },
  "tracker/session.ts": {
    reason: "Load the viewer's records.",
    exports: ["ownerKey", "viewerLabel", "toRecords", "sessionFromIdentity", "sessionFor", "withViewerRequest"],
  },
  "tracker/store.ts": { reason: "Read and write records.", exports: ["ensureViewer", "readTracker", "applyTrackerAction"] },
  "views.ts": { reason: "Return named filters.", exports: ["validateViews", "getSavedViews"] },
  "workflow-governance.ts": { reason: "Validates events.", exports: ["parseWorkflowEvents"] },
};

// ----------------------------------------------------------------- the checks

const LIB = __dirname;

function modules(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return modules(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

/** Every exported function under lib/, as "module.ts#name" with the function itself. */
async function exportedFunctions(): Promise<Map<string, unknown>> {
  const found = new Map<string, unknown>();
  for (const path of modules(LIB)) {
    const loaded: Record<string, unknown> = await import(/* @vite-ignore */ path);
    const file = relative(LIB, path).split(sep).join("/");
    for (const [name, value] of Object.entries(loaded)) {
      if (typeof value === "function") found.set(`${file}#${name}`, value);
    }
  }
  return found;
}

const isUnknown = (value: unknown) => value === null || value === "Unknown" || value === "unknown";

describe("unknown is not zero", async () => {
  const exported = await exportedFunctions();
  const guarded = new Set(GUARDED.map((entry) => entry.measure));
  const plain = Object.entries(NOT_A_MEASURE).flatMap(([file, entry]) => entry.exports.map((name) => `${file}#${name}`));

  it("finds the modules it checks", () => {
    expect(exported.size).toBeGreaterThan(100);
    expect(exported.has("engagement/value.ts#median")).toBe(true);
    expect(exported.has("tracker/edit.ts#newAccount")).toBe(true);
  });

  it("classifies every exported function exactly once", () => {
    const lists = (key: string, value: unknown) =>
      [guarded.has(value) && "GUARDED", key in EXCEPTIONS && "EXCEPTIONS", plain.includes(key) && "NOT_A_MEASURE"].filter(Boolean);
    const wrong = [...exported]
      .map(([key, value]) => ({ key, in: lists(key, value) }))
      .filter((entry) => entry.in.length !== 1);
    expect(wrong, "a new export under lib/ needs an entry in lib/unknown-not-zero.test.ts").toEqual([]);
  });

  it("classifies nothing that is no longer exported", () => {
    const values = new Set(exported.values());
    const stale = [
      ...[...Object.keys(EXCEPTIONS), ...plain].filter((key) => !exported.has(key)),
      ...GUARDED.filter((entry) => !values.has(entry.measure)).map((entry) => entry.name),
    ];
    expect(stale).toEqual([]);
  });

  it("gives a reason for every function it does not guard", () => {
    const reasons = [...Object.values(EXCEPTIONS), ...Object.values(NOT_A_MEASURE).map((entry) => entry.reason)];
    expect(reasons.filter((reason) => reason.trim().length < 10)).toEqual([]);
  });

  it.each(GUARDED.map((entry) => [entry.name, entry] as const))("%s reads Unknown for missing input", (_name, entry) => {
    const { figures, calls } = entry.unknown();
    expect(calls, "the entry never calls the measure").toBeGreaterThan(0);
    expect(Object.keys(figures).length).toBeGreaterThan(0);
    const notUnknown = Object.entries(figures).filter(([, value]) => !isUnknown(value));
    expect(notUnknown).toEqual([]);
  });

  it.each(GUARDED.map((entry) => [entry.name, entry] as const))("%s keeps a real zero", (_name, entry) => {
    const { figures, calls } = entry.zero();
    expect(calls, "the entry never calls the measure").toBeGreaterThan(0);
    expect(Object.keys(figures).length).toBeGreaterThan(0);
    for (const [label, [actual, expected]] of Object.entries(figures)) {
      expect(isUnknown(actual), `${label} reads Unknown although a zero was recorded`).toBe(false);
      expect(actual, label).toEqual(expected);
    }
  });

  it("keeps the exception of the health formula to what its reason says", () => {
    const seatless = computeHealth({ seats: 0, activeUsers: 0, weeklyActiveUsers: [], openBlockers: [] });
    expect(seatless.breakdown.utilizationPts).toBe(0);
    expect(seatless.breakdown.reviewedCompletionPts).toBeNull();
    expect(seatless.unknownComponents).toEqual(["reviewedCompletion"]);
  });
});
