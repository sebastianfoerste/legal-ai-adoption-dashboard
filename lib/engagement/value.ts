import { formatDate } from "./as-of";
import type { PhaseMeasurement, TaskObservation, ValueMeasurement } from "./schema";

/** Fewer timed, accepted results than this per phase and the medians are not compared. */
export const MIN_SAMPLE = 10;
/** Smaller time differences than this are treated as no change. */
export const MIN_TIME_IMPROVEMENT = 0.1;

export const COMPONENT_SUM_LABEL =
  "Sum of component medians (not an observed median of task totals)";

type Components = { producing: number | null; humanReview: number | null; correction: number | null };

/** How far the values behind a median lie apart. Unknown figures are `null`, never 0. */
export interface Spread {
  /** Values behind the median. */
  n: number;
  /** 25th and 75th percentile, from MIN_SAMPLE values. */
  p25: number | null;
  p75: number | null;
  /** Smallest and largest value, from two values. */
  min: number | null;
  max: number | null;
}

export interface PhaseSummary {
  label: string;
  window: string;
  basis: PhaseMeasurement["basis"];
  /** Distinct attempts started, failed ones included. `null` when only a summary exists. */
  attempts: number | null;
  /** Attempts that reached an accepted result. For a summary: the sampled results. */
  accepted: number;
  abandoned: number | null;
  rejected: number | null;
  acceptanceRate: number | null;
  duplicatesIgnored: number;
  /** Accepted results with production, review and correction all recorded. */
  timedResults: number;
  smallSample: boolean;
  /** Median of each accepted task's own total. `null` for a component summary. */
  medianActiveMinutes: number | null;
  componentMedians: Components;
  /** Only for a component summary, and only ever shown under COMPONENT_SUM_LABEL. */
  componentMedianSum: number | null;
  medianWaitingMinutes: number | null;
  medianElapsedMinutes: number | null;
  elapsedKnown: number;
  /** Attempts, failed ones included, with a complete time record. `null` for a component summary. */
  attemptsTimed: number | null;
  /** The spread behind each median above. For a component summary only `n` is recorded. */
  spread: Record<"active" | "producing" | "humanReview" | "correction" | "elapsed", Spread>;
  /**
   * All recorded active minutes, failed attempts included, divided by accepted results.
   * `null` when no attempt records a minute. A lower bound while `attemptsTimed` is below
   * `attempts`, because an unrecorded step adds nothing to it.
   */
  activeMinutesPerAcceptedResult: number | null;
  qualityFailures: number | null;
  qualityChecked: number;
  qualityFailureRate: number | null;
  reworkedResults: number | null;
  reworkKnown: number;
  reworkRate: number | null;
}

export interface FinancialIllustration {
  status: "illustrated" | "not_calculated";
  annualValueEur: number | null;
  formula: string | null;
  assumptions: string[];
  reason: string | null;
}

export interface ValueAssessment {
  measurement: ValueMeasurement;
  baseline: PhaseSummary;
  followUp: PhaseSummary | null;
  observedChangeMinutes: number | null;
  observedChangeRatio: number | null;
  /** Effort per accepted result. Reported apart from quality so one cannot hide the other. */
  productivity: "improved" | "not_improved" | "unknown";
  quality: "not_worse" | "worse" | "unknown";
  verdict: "demonstrated" | "not_demonstrated" | "unknown";
  observed: string[];
  reasons: string[];
  missingEvidence: string[];
  caveats: string[];
  attribution: {
    status: "not_established" | "supported_by_comparison";
    statement: string;
    confounders: string[];
  };
  financial: FinancialIllustration;
}

const share = (part: number | null, whole: number | null): number | null =>
  part === null || whole === null || whole === 0 ? null : part / whole;

const pct = (value: number) => `${Math.round(value * 100)}%`;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Percentile by linear interpolation: the value at position (n − 1) × p of the sorted values,
 * counted from 0. At p = 0.5 it is the median. Other methods give other quartiles for a small
 * sample, so lib/engagement/dispersion.test.ts pins this one.
 */
export function percentile(values: number[], p: number): number | null {
  if (!(p >= 0 && p <= 1)) throw new Error(`a percentile is asked for as a share from 0 to 1, got ${p}`);
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * p;
  const below = sorted[Math.floor(position)];
  const above = sorted[Math.ceil(position)];
  return below + (above - below) * (position - Math.floor(position));
}

/** Quartiles need MIN_SAMPLE values, the sample size the medians are compared from. */
export function spreadOf(values: number[]): Spread {
  const quartile = (p: number) => (values.length < MIN_SAMPLE ? null : percentile(values, p));
  const enough = values.length >= 2;
  return {
    n: values.length,
    p25: quartile(0.25),
    p75: quartile(0.75),
    min: enough ? Math.min(...values) : null,
    max: enough ? Math.max(...values) : null,
  };
}

const minutesText = (value: number) => String(Number(value.toFixed(1)));

/**
 * The note beside a median: the 75th percentile and n. "full" adds the 25th percentile and the
 * range, for the task totals the verdict compares.
 */
export function spreadText(spread: Spread, detail: "short" | "full" = "short"): string {
  const { n, p25, p75, min, max } = spread;
  if (n >= 2 && (min === null || max === null)) return `spread Unknown, n = ${n}`;
  const range = detail === "full" && min !== null && max !== null ? [`range ${minutesText(min)} to ${minutesText(max)} min`] : [];
  if (p25 === null || p75 === null) return [...range, `n = ${n}`, "too few for a percentile"].join(", ");
  const percentiles =
    detail === "full"
      ? `25th to 75th percentile ${minutesText(p25)} to ${minutesText(p75)} min`
      : `75th percentile ${minutesText(p75)} min`;
  return [percentiles, ...range, `n = ${n}`].join(", ");
}

const known = (values: (number | null)[]): number[] =>
  values.filter((value): value is number => value !== null);

/** A task's own total. `null` unless production, review and correction are all recorded. */
export function taskActiveMinutes(task: TaskObservation): number | null {
  const { producing, humanReview, correction } = task.activeMinutes;
  return producing === null || humanReview === null || correction === null
    ? null
    : producing + humanReview + correction;
}

function summarizeTasks(
  phase: Extract<PhaseMeasurement, { basis: "task_observations" }>,
): Omit<PhaseSummary, "label" | "window"> {
  // The same attempt recorded twice would count twice in every denominator.
  const seen = new Set<string>();
  const tasks = phase.tasks.filter((task) => (seen.has(task.id) ? false : seen.add(task.id)));
  const accepted = tasks.filter((task) => task.status === "accepted");
  const totals = known(accepted.map(taskActiveMinutes));
  const quality = accepted.filter((task) => task.qualityFailure !== null);
  const rework = accepted.filter((task) => task.reworked !== null);
  const elapsed = known(accepted.map((task) => task.elapsedMinutes));
  const producing = known(accepted.map((task) => task.activeMinutes.producing));
  const humanReview = known(accepted.map((task) => task.activeMinutes.humanReview));
  const correction = known(accepted.map((task) => task.activeMinutes.correction));
  // Effort on failed attempts is still effort. Partly recorded tasks count what is recorded.
  const recordedMinutes = known(
    tasks.flatMap(({ activeMinutes }) => [activeMinutes.producing, activeMinutes.humanReview, activeMinutes.correction]),
  );
  const qualityFailures = quality.filter((task) => task.qualityFailure).length;
  const reworkedResults = rework.filter((task) => task.reworked).length;
  return {
    basis: "task_observations",
    attempts: tasks.length,
    accepted: accepted.length,
    abandoned: tasks.filter((task) => task.status === "abandoned").length,
    rejected: tasks.filter((task) => task.status === "rejected").length,
    acceptanceRate: share(accepted.length, tasks.length),
    duplicatesIgnored: phase.tasks.length - tasks.length,
    timedResults: totals.length,
    smallSample: totals.length < MIN_SAMPLE,
    medianActiveMinutes: median(totals),
    componentMedians: {
      producing: median(producing),
      humanReview: median(humanReview),
      correction: median(correction),
    },
    componentMedianSum: null,
    medianWaitingMinutes: median(known(accepted.map((task) => task.waitingMinutes))),
    medianElapsedMinutes: median(elapsed),
    elapsedKnown: elapsed.length,
    attemptsTimed: tasks.filter((task) => taskActiveMinutes(task) !== null).length,
    spread: {
      active: spreadOf(totals),
      producing: spreadOf(producing),
      humanReview: spreadOf(humanReview),
      correction: spreadOf(correction),
      elapsed: spreadOf(elapsed),
    },
    activeMinutesPerAcceptedResult:
      accepted.length === 0 || recordedMinutes.length === 0
        ? null
        : Math.round(recordedMinutes.reduce((sum, value) => sum + value, 0) / accepted.length),
    qualityFailures: quality.length === 0 ? null : qualityFailures,
    qualityChecked: quality.length,
    qualityFailureRate: share(qualityFailures, quality.length),
    reworkedResults: rework.length === 0 ? null : reworkedResults,
    reworkKnown: rework.length,
    reworkRate: share(reworkedResults, rework.length),
  };
}

function summarizeComponents(
  phase: Extract<PhaseMeasurement, { basis: "component_summary" }>,
): Omit<PhaseSummary, "label" | "window"> {
  const { producing, humanReview, correction } = phase.medianMinutes;
  // One median per step is all that was recorded: its sample size is known, its spread is not.
  const sizeOnly = (value: number | null): Spread => ({
    n: value === null ? 0 : phase.sampleSize,
    p25: null,
    p75: null,
    min: null,
    max: null,
  });
  return {
    basis: "component_summary",
    attempts: null,
    accepted: phase.sampleSize,
    abandoned: null,
    rejected: null,
    acceptanceRate: null,
    duplicatesIgnored: 0,
    timedResults: phase.sampleSize,
    smallSample: phase.sampleSize < MIN_SAMPLE,
    medianActiveMinutes: null,
    componentMedians: phase.medianMinutes,
    componentMedianSum:
      producing === null || humanReview === null || correction === null
        ? null
        : producing + humanReview + correction,
    medianWaitingMinutes: null,
    medianElapsedMinutes: null,
    elapsedKnown: 0,
    attemptsTimed: null,
    spread: {
      active: sizeOnly(null),
      producing: sizeOnly(producing),
      humanReview: sizeOnly(humanReview),
      correction: sizeOnly(correction),
      elapsed: sizeOnly(null),
    },
    activeMinutesPerAcceptedResult: null,
    qualityFailures: phase.qualityFailures,
    qualityChecked: phase.qualityFailures === null ? 0 : phase.sampleSize,
    qualityFailureRate: share(phase.qualityFailures, phase.sampleSize),
    reworkedResults: phase.reworkedResults,
    reworkKnown: phase.reworkedResults === null ? 0 : phase.sampleSize,
    reworkRate: share(phase.reworkedResults, phase.sampleSize),
  };
}

export function summarizePhase(phase: PhaseMeasurement): PhaseSummary {
  return {
    label: phase.label,
    window: `${formatDate(phase.periodStart)} to ${formatDate(phase.periodEnd)}`,
    ...(phase.basis === "task_observations" ? summarizeTasks(phase) : summarizeComponents(phase)),
  };
}

function financialIllustration(
  measurement: ValueMeasurement,
  verdict: ValueAssessment["verdict"],
  savedMinutes: number | null,
): FinancialIllustration {
  const none = (reason: string): FinancialIllustration => ({
    status: "not_calculated",
    annualValueEur: null,
    formula: null,
    assumptions: [],
    reason,
  });
  if (verdict !== "demonstrated" || savedMinutes === null) {
    return none("No financial figure is calculated unless an improvement in time and quality was observed.");
  }
  const inputs = measurement.financialAssumptions;
  if (!inputs) return none("No cost and volume assumptions are recorded for this workflow.");

  const annualValueEur =
    Math.round(((savedMinutes / 60) * inputs.annualResults * inputs.hourlyCostEur) / 100) * 100;
  return {
    status: "illustrated",
    annualValueEur,
    formula: `${savedMinutes} minutes ÷ 60 × ${inputs.annualResults} results per year × EUR ${inputs.hourlyCostEur} per hour, rounded to the nearest EUR 100`,
    assumptions: [
      `Hourly cost: EUR ${inputs.hourlyCostEur}. ${inputs.hourlyCostBasis}`,
      `Volume: ${inputs.annualResults} results per year. ${inputs.annualResultsBasis}`,
      "The observed difference in median active time per accepted result persists for a full year.",
      "The difference is caused by the workflow change. This is not established (see attribution).",
      "Freed time is redeployed to work of the same hourly value.",
    ],
    reason: null,
  };
}

const attemptsText = (phase: PhaseSummary) =>
  `${phase.accepted} of ${phase.attempts} attempts (${pct(phase.acceptanceRate as number)})`;

/** What is missing or weak in one phase. Mutates the two lists it is given. */
function phaseGaps(phase: PhaseSummary, missingEvidence: string[], caveats: string[]) {
  if (phase.basis === "component_summary") {
    missingEvidence.push(
      `${phase.label}: per-task observations. Only one median per component is recorded, so a median of task totals cannot be computed.`,
    );
    caveats.push(
      `${phase.label}: abandoned and rejected attempts were not captured, so the share of attempts that reached an accepted result is unknown.`,
    );
  } else {
    if (phase.duplicatesIgnored > 0) {
      caveats.push(`${phase.label}: ${phase.duplicatesIgnored} duplicate task record(s) ignored.`);
    }
    const untimed = phase.accepted - phase.timedResults;
    if (untimed > 0) {
      caveats.push(
        `${phase.label}: ${untimed} of ${phase.accepted} accepted results have no complete time record and are left out of the median.`,
      );
    }
    if (
      phase.activeMinutesPerAcceptedResult !== null &&
      phase.attempts !== null &&
      phase.attemptsTimed !== null &&
      phase.attemptsTimed < phase.attempts
    ) {
      caveats.push(
        `${phase.label}: active minutes are complete for ${phase.attemptsTimed} of ${phase.attempts} attempts, so active minutes per accepted result is a lower bound.`,
      );
    }
    if (phase.medianActiveMinutes === null) {
      missingEvidence.push(`${phase.label}: production, review and correction minutes per task`);
    }
    if (phase.elapsedKnown < phase.accepted) {
      caveats.push(
        `${phase.label}: elapsed and waiting time recorded for ${phase.elapsedKnown} of ${phase.accepted} accepted results.`,
      );
    }
    if (phase.qualityChecked > 0 && phase.qualityChecked < phase.accepted) {
      caveats.push(
        `${phase.label}: quality checked on ${phase.qualityChecked} of ${phase.accepted} accepted results.`,
      );
    }
  }
  if (phase.qualityFailureRate === null) missingEvidence.push(`${phase.label}: quality failures`);
  if (phase.reworkRate === null) caveats.push(`${phase.label}: rework was not captured.`);
  if (phase.smallSample) {
    missingEvidence.push(
      `${phase.label}: at least ${MIN_SAMPLE} timed, accepted results (only ${phase.timedResults} sampled)`,
    );
  }
}

export function assessValue(measurement: ValueMeasurement): ValueAssessment {
  const baseline = summarizePhase(measurement.baseline);
  const followUp = measurement.followUp ? summarizePhase(measurement.followUp) : null;

  const observed: string[] = [];
  const reasons: string[] = [];
  const missingEvidence: string[] = [];
  const caveats: string[] = [];

  let observedChangeMinutes: number | null = null;
  let observedChangeRatio: number | null = null;
  let productivity: ValueAssessment["productivity"] = "unknown";
  let quality: ValueAssessment["quality"] = "unknown";
  let verdict: ValueAssessment["verdict"] = "unknown";

  if (!followUp) {
    missingEvidence.push("Follow-up measurement of time to an acceptable result");
  } else {
    phaseGaps(baseline, missingEvidence, caveats);
    phaseGaps(followUp, missingEvidence, caveats);

    const before = baseline.medianActiveMinutes;
    const after = followUp.medianActiveMinutes;
    if (before !== null && after !== null) {
      observedChangeMinutes = after - before;
      observedChangeRatio = before > 0 ? observedChangeMinutes / before : null;
      observed.push(
        `Median active time per accepted result, with production, review and correction summed per task: ${before} minutes (${baseline.timedResults} results) before, ${after} minutes (${followUp.timedResults} results) after.`,
      );
    } else if (baseline.componentMedianSum !== null && followUp.componentMedianSum !== null) {
      observed.push(
        `${COMPONENT_SUM_LABEL}: ${baseline.componentMedianSum} minutes (${baseline.accepted} results) before, ${followUp.componentMedianSum} minutes (${followUp.accepted} results) after. Indicative only.`,
      );
    }
    if (baseline.acceptanceRate !== null && followUp.acceptanceRate !== null) {
      observed.push(
        `Attempts that reached an accepted result: ${attemptsText(baseline)} before, ${attemptsText(followUp)} after. The rest were abandoned or rejected.`,
      );
    }
    if (
      baseline.activeMinutesPerAcceptedResult !== null &&
      followUp.activeMinutesPerAcceptedResult !== null
    ) {
      observed.push(
        `Active minutes per accepted result, effort on failed attempts included: ${baseline.activeMinutesPerAcceptedResult} before, ${followUp.activeMinutesPerAcceptedResult} after.`,
      );
    }
    if (baseline.medianElapsedMinutes !== null && followUp.medianElapsedMinutes !== null) {
      observed.push(
        `Median elapsed time, waiting included: ${baseline.medianElapsedMinutes} minutes before, ${followUp.medianElapsedMinutes} minutes after. Waiting is not effort and does not enter the verdict.`,
      );
    }
    if (baseline.qualityFailureRate !== null && followUp.qualityFailureRate !== null) {
      observed.push(
        `Quality failures: ${baseline.qualityFailures} of ${baseline.qualityChecked} (${pct(baseline.qualityFailureRate)}) before, ${followUp.qualityFailures} of ${followUp.qualityChecked} (${pct(followUp.qualityFailureRate)}) after.`,
      );
    }
    if (baseline.reworkRate !== null && followUp.reworkRate !== null) {
      observed.push(
        `Rework: ${baseline.reworkedResults} of ${baseline.reworkKnown} (${pct(baseline.reworkRate)}) before, ${followUp.reworkedResults} of ${followUp.reworkKnown} (${pct(followUp.reworkRate)}) after.`,
      );
    }

    if (missingEvidence.length === 0 && observedChangeRatio !== null) {
      const faster = observedChangeRatio <= -MIN_TIME_IMPROVEMENT;
      const acceptanceHeld =
        (followUp.acceptanceRate as number) >= (baseline.acceptanceRate as number);
      const failuresNotWorse =
        (followUp.qualityFailureRate as number) <= (baseline.qualityFailureRate as number);
      const reworkNotWorse =
        baseline.reworkRate === null ||
        followUp.reworkRate === null ||
        followUp.reworkRate <= baseline.reworkRate;
      if (!faster) {
        reasons.push(
          `Time to an acceptable result did not fall by at least ${pct(MIN_TIME_IMPROVEMENT)}.`,
        );
      }
      if (!acceptanceHeld) reasons.push("A smaller share of attempts reached an accepted result.");
      if (!failuresNotWorse) reasons.push("The quality-failure rate rose.");
      if (!reworkNotWorse) reasons.push("The rework rate rose.");
      productivity = faster && acceptanceHeld ? "improved" : "not_improved";
      quality = failuresNotWorse && reworkNotWorse ? "not_worse" : "worse";
      verdict = reasons.length === 0 ? "demonstrated" : "not_demonstrated";
      if (verdict === "demonstrated") {
        reasons.push(
          "Time fell, at least as many attempts were accepted, and neither quality failures nor rework increased.",
        );
      }
    }
  }

  if (measurement.preToolEstimate) {
    caveats.push(
      `Reference without the tool: ${measurement.preToolEstimate.minutes} minutes. ${measurement.preToolEstimate.basis}`,
    );
  }

  const comparison = measurement.comparisonGroup;
  const attribution: ValueAssessment["attribution"] = comparison
    ? {
        status: "supported_by_comparison",
        statement: `A comparison group supports a causal reading: ${comparison.description}`,
        confounders: measurement.concurrentChanges,
      }
    : {
        status: "not_established",
        statement:
          "This is a before-and-after observation without a comparison group. That the intervention caused the change is an assumption, not a finding.",
        confounders: measurement.concurrentChanges,
      };

  return {
    measurement,
    baseline,
    followUp,
    observedChangeMinutes,
    observedChangeRatio,
    productivity,
    quality,
    verdict,
    observed,
    reasons,
    missingEvidence,
    caveats,
    attribution,
    financial: financialIllustration(
      measurement,
      verdict,
      observedChangeMinutes === null ? null : -observedChangeMinutes,
    ),
  };
}
