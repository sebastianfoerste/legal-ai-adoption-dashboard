import type { Account, WorkflowUsage } from "./schema";

/**
 * Attribution coverage: how much of the licensed use the workflow records speak for.
 *
 * Runs, outputs and workflow active users come from the workflow usage records
 * (data/workflows.json), seats and weekly active users from the account records. A seat is
 * attributed when its practice group has at least one workflow in the usage records of that
 * account. Adoption series and time measurements are separate records and are not read here. A
 * practice group without a workflow is not idle; the usage records only say nothing about it.
 *
 * Two rules decide whether figures can be compared. Neither threshold is calibrated against
 * observed data (docs/MEASUREMENT_DICTIONARY.md, section 2):
 * - a single workflow with more active users than its group has seats means the two sources
 *   disagree. This check never adds users across workflows, since one person may use several;
 * - below MIN_ATTRIBUTED_SHARE the figures speak for less than half of the seats.
 *
 * Counts of seats only, never a list of people.
 */
export const MIN_ATTRIBUTED_SHARE = 0.5;

export type GroupStatus = "consistent" | "above_latest_week" | "above_seats" | "no_workflow" | "no_seats";

/** One practice group in one account. */
export interface GroupCheck {
  practiceGroup: string;
  /** null when the account records no such practice group. */
  seats: number | null;
  /** The group's latest weekly count; null as for `seats`. */
  activeUsers: number | null;
  workflows: number;
  /** Active users of the workflow with the most; null without a workflow. */
  workflowActiveUsers: number | null;
  status: GroupStatus;
}

export interface Attribution {
  /** null when the seats are not recorded or do not add up, never 0. */
  attributedSeats: number | null;
  seats: number | null;
  share: number | null;
  interpretable: boolean;
  /** Why it is not interpretable; empty when it is. */
  reasons: string[];
}

type AccountSeats = Pick<Account, "id" | "seats" | "practiceGroups">;

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const groupSeatsOf = (account: AccountSeats) => sum(account.practiceGroups.map((group) => group.seats));
const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

/** The attribution of a group that nothing is known about. */
export const NO_ATTRIBUTION: Attribution = {
  attributedSeats: null,
  seats: null,
  share: null,
  interpretable: false,
  reasons: ["No seats are recorded."],
};

function statusOf(seats: number | null, activeUsers: number | null, workflowUsers: number | null): GroupStatus {
  if (workflowUsers === null) return "no_workflow";
  if (seats === null || activeUsers === null) return "no_seats";
  if (workflowUsers > seats) return "above_seats";
  return workflowUsers > activeUsers ? "above_latest_week" : "consistent";
}

function checkGroups(account: AccountSeats, workflows: WorkflowUsage[]): GroupCheck[] {
  const recorded = workflows.filter((workflow) => workflow.accountId === account.id);
  const names = new Set([
    ...account.practiceGroups.map((group) => group.name),
    ...recorded.map((workflow) => workflow.practiceGroup),
  ]);
  return [...names].map((practiceGroup) => {
    const group = account.practiceGroups.find((candidate) => candidate.name === practiceGroup);
    const users = recorded.filter((workflow) => workflow.practiceGroup === practiceGroup).map((workflow) => workflow.activeUsers);
    const seats = group?.seats ?? null;
    const activeUsers = group?.activeUsers ?? null;
    const workflowActiveUsers = users.length === 0 ? null : Math.max(...users);
    return {
      practiceGroup,
      seats,
      activeUsers,
      workflows: users.length,
      workflowActiveUsers,
      status: statusOf(seats, activeUsers, workflowActiveUsers),
    };
  });
}

/**
 * `where` names what is counted ("practice group" on an account, "account" for a group), and
 * `seatsDoNotAddUp` is set when group seats exceed account seats, which leaves the share unknown.
 */
function attributionOf(groups: GroupCheck[], seats: number | null, where: string, seatsDoNotAddUp: string | null): Attribution {
  const count = (status: GroupStatus) => groups.filter((group) => group.status === status).length;
  const unknown = !seats || seatsDoNotAddUp !== null || count("no_seats") > 0;
  const attributedSeats = unknown ? null : sum(groups.filter((group) => group.workflows > 0).map((group) => group.seats ?? 0));
  const share = attributedSeats === null || !seats ? null : attributedSeats / seats;
  const reasons: string[] = [];
  if (!seats) reasons.push(...NO_ATTRIBUTION.reasons);
  if (seatsDoNotAddUp !== null) reasons.push(seatsDoNotAddUp);
  if (seats && count("no_seats") > 0) {
    reasons.push(`In ${plural(count("no_seats"), where)} a workflow is recorded, but no seats are.`);
  }
  if (count("above_seats") > 0) {
    reasons.push(`In ${plural(count("above_seats"), where)} a workflow has more active users than the group has seats.`);
  }
  if (share !== null && share < MIN_ATTRIBUTED_SHARE) {
    reasons.push(`Fewer than ${Math.round(MIN_ATTRIBUTED_SHARE * 100)}% of the seats are attributed.`);
  }
  return { attributedSeats, seats: seats || null, share, interpretable: reasons.length === 0, reasons };
}

/** The practice groups of one account, and the share of all its seats that is attributed. */
export function accountAttribution(
  account: AccountSeats,
  workflows: WorkflowUsage[],
): { groups: GroupCheck[]; groupSeats: number; attribution: Attribution } {
  const groups = checkGroups(account, workflows);
  const groupSeats = groupSeatsOf(account);
  const mismatch = groupSeats > account.seats ? "The practice groups hold more seats than the account." : null;
  return { groups, groupSeats, attribution: attributionOf(groups, account.seats, "practice group", mismatch) };
}

/** One practice group across accounts: the share of its seats that is attributed. */
export function practiceGroupAttribution(
  practiceGroup: string,
  accounts: AccountSeats[],
  workflows: WorkflowUsage[],
): Attribution {
  const holding = accounts.filter((account) => account.practiceGroups.some((group) => group.name === practiceGroup));
  const checks = accounts.flatMap((account) => checkGroups(account, workflows).filter((group) => group.practiceGroup === practiceGroup));
  const mismatched = holding.filter((account) => groupSeatsOf(account) > account.seats).length;
  return attributionOf(
    checks,
    holding.length === 0 ? null : sum(checks.map((group) => group.seats ?? 0)),
    "account",
    mismatched > 0 ? `In ${plural(mismatched, "account")} the practice groups hold more seats than the account.` : null,
  );
}

/** "Attributed: 18 of 50 seats", or "Attributed: Unknown". The same words on every page. */
export const formatAttributed = ({ attributedSeats, seats }: Attribution): string =>
  attributedSeats === null || seats === null ? "Attributed: Unknown" : `Attributed: ${attributedSeats} of ${seats} seats`;
