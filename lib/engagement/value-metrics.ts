import type { ValueMeasurement } from "./schema";
import { assessValue, type PhaseSummary, type ValueAssessment } from "./value";

/**
 * Cost per outcome and time saved, from the value measurements (`value.ts`). An outcome is a
 * result the responsible lawyer accepted.
 *
 * No cost rate is stored or assumed: the reader supplies one, and without it every cost is
 * Unknown. The rate recorded for the financial illustration of a measurement is an assumption
 * of that illustration and is not used here.
 */

/** Highest rate that is read, so that a slipped digit is reported instead of multiplied. */
export const MAX_COST_PER_HOUR = 10_000;

export interface CostRate {
  /** EUR per hour of active work. `null` until the reader supplies one. */
  eurPerHour: number | null;
  /** A rate was given and could not be read. The value itself is not repeated. */
  ignored: boolean;
}

/** Reads `?costPerHour=`. Digits with up to two decimals after a point; anything else is ignored. */
export function readCostPerHour(requested: string | string[] | undefined): CostRate {
  const text = (Array.isArray(requested) ? requested[0] : requested)?.trim() ?? "";
  if (text === "") return { eurPerHour: null, ignored: false };
  const value = /^\d{1,5}(\.\d{1,2})?$/.test(text) ? Number(text) : null;
  return value === null || value > MAX_COST_PER_HOUR
    ? { eurPerHour: null, ignored: true }
    : { eurPerHour: value, ignored: false };
}

export interface OutcomeCost {
  /** Active minutes per accepted result, effort on failed attempts included. */
  minutes: number | null;
  /** Those minutes at the reader's rate, to the cent. */
  eur: number | null;
  /** Some attempts have no complete time record, so both figures are at least this high. */
  lowerBound: boolean;
  /** Why a figure is Unknown; `null` when both are known. */
  reason: string | null;
}

/** What one accepted result took in one phase, and what that time cost at the given rate. */
export function costPerOutcome(phase: PhaseSummary | null, eurPerHour: number | null): OutcomeCost {
  const unknown = (reason: string): OutcomeCost => ({ minutes: null, eur: null, lowerBound: false, reason });
  if (phase === null) return unknown("Not measured.");
  if (phase.basis === "component_summary") {
    return unknown("Only a median per step is recorded. The effort on failed attempts is not.");
  }
  if (phase.accepted === 0) return unknown("No accepted result to divide by.");
  const minutes = phase.activeMinutesPerAcceptedResult;
  if (minutes === null) return unknown("No active minutes are recorded.");
  return {
    minutes,
    eur: eurPerHour === null ? null : Math.round((minutes / 60) * eurPerHour * 100) / 100,
    lowerBound: phase.attempts === null || phase.attemptsTimed === null || phase.attemptsTimed < phase.attempts,
    reason: eurPerHour === null ? "No cost rate given." : null,
  };
}

export interface OutcomeValue {
  value: ValueAssessment;
  accountName: string;
  cost: {
    baseline: OutcomeCost;
    followUp: OutcomeCost;
    /** Follow-up minus baseline. `null` when either is Unknown or only a lower bound. */
    changeEur: number | null;
  };
  /**
   * Baseline minus follow-up of the median active time per accepted result, the change the
   * verdict reads. Negative when a result took longer.
   */
  minutesSavedPerResult: number | null;
}

export interface ValueMetrics {
  rows: OutcomeValue[];
  /** Accounts without a value measurement. Their cost and time saved are Unknown, not 0. */
  unmeasuredAccounts: string[];
}

export function valueMetrics(
  accounts: readonly { id: string; name: string }[],
  measurements: readonly ValueMeasurement[],
  eurPerHour: number | null,
): ValueMetrics {
  const rows = accounts.flatMap((account) =>
    measurements
      .filter((measurement) => measurement.accountId === account.id)
      .map((measurement): OutcomeValue => {
        const value = assessValue(measurement);
        const baseline = costPerOutcome(value.baseline, eurPerHour);
        const followUp = costPerOutcome(value.followUp, eurPerHour);
        const comparable = !baseline.lowerBound && !followUp.lowerBound;
        return {
          value,
          accountName: account.name,
          cost: {
            baseline,
            followUp,
            changeEur:
              baseline.eur === null || followUp.eur === null || !comparable
                ? null
                : Math.round((followUp.eur - baseline.eur) * 100) / 100,
          },
          // Subtracted from 0, because negating a change of 0 gives -0.
          minutesSavedPerResult: value.observedChangeMinutes === null ? null : 0 - value.observedChangeMinutes,
        };
      }),
  );
  const measured = new Set(measurements.map((measurement) => measurement.accountId));
  return {
    rows,
    unmeasuredAccounts: accounts.filter((account) => !measured.has(account.id)).map((account) => account.name),
  };
}

const minutesText = (value: number) => `${Number(value.toFixed(1))} min`;

/** "77.5 min less", "37.5 min more", "no change" or Unknown. A result that took longer is never "saved". */
export function formatMinutesSaved(minutes: number | null): string {
  if (minutes === null) return "Unknown";
  if (minutes === 0) return "no change";
  return `${minutesText(Math.abs(minutes))} ${minutes > 0 ? "less" : "more"}`;
}

/** "EUR 12.00", "at least EUR 12.00" or Unknown. */
export function formatEur(eur: number | null, lowerBound = false): string {
  if (eur === null) return "Unknown";
  const amount = eur.toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${lowerBound ? "at least " : ""}EUR ${amount}`;
}

/** "EUR 12.00 less", "EUR 12.00 more", "no change" or Unknown. */
export function formatCostChange(eur: number | null): string {
  if (eur === null) return "Unknown";
  if (eur === 0) return "no change";
  return `${formatEur(Math.abs(eur))} ${eur < 0 ? "less" : "more"}`;
}
