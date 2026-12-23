import { isIsoDate } from "../engagement/as-of";
import {
  accountSchema,
  blockerSchema,
  feedbackItemSchema,
  personaSchema,
  type Account,
  type Blocker,
  type FeedbackItem,
} from "../schema";

export const LIMITS = {
  accounts: 40,
  blockers: 200,
  feedback: 200,
  name: 80,
  text: 1000,
  seats: 100_000,
} as const;

export type TrackerError = "invalid" | "forbidden" | "limit";

const CONTROL = /[\u0000-\u001f]/;

export function readLabel(raw: string, max: number = LIMITS.name): string | null {
  const text = raw.trim();
  if (text.length < 1 || text.length > max || CONTROL.test(text)) return null;
  return text;
}

export function readCount(raw: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  if (!Number.isSafeInteger(value) || value < min || value > max) return null;
  return value;
}

export function readDate(raw: string): string | null {
  const text = raw.trim();
  return isIsoDate(text) ? text : null;
}

/** Account totals the health score reads. Practice-group counts stay as recorded. */
export function withUsage(
  account: Account,
  patch: { name: string; type: Account["type"]; seats: number; activeUsers: number; renewalDate: string },
): Account {
  const weekly =
    account.weeklyActiveUsers.length >= 2
      ? [...account.weeklyActiveUsers.slice(0, -1), patch.activeUsers]
      : [patch.activeUsers, patch.activeUsers];
  return accountSchema.parse({
    ...account,
    name: patch.name,
    type: patch.type,
    seats: patch.seats,
    activeUsers: patch.activeUsers,
    renewalDate: patch.renewalDate,
    weeklyActiveUsers: weekly,
  });
}

/**
 * An account from the form. The form asks for totals, so everything else is not captured: no
 * practice group, no persona row and no score from an earlier QBR.
 */
export function newAccount(input: {
  id: string;
  name: string;
  type: Account["type"];
  seats: number;
  activeUsers: number;
  renewalDate: string;
}): Account {
  return accountSchema.parse({
    id: input.id,
    name: input.name,
    type: input.type,
    seats: input.seats,
    activeUsers: input.activeUsers,
    weeklyActiveUsers: [input.activeUsers, input.activeUsers],
    practiceGroups: [],
    personas: [],
    renewalDate: input.renewalDate,
    previousHealthScore: null,
  });
}

/** The ids of accounts created in the tracker; the bundled samples are acct-001 to acct-005. */
const CREATED_ACCOUNT = /^acct-[0-9a-f]{8}-[0-9a-f]{4}-/;

/**
 * An account as stored. Rows created earlier hold a last QBR score of 0, and a practice group
 * "Corporate" and a persona row worked out from the totals. The form never asked for any of
 * them, so for a created account they are read as not captured. Otherwise its seats would
 * count as Corporate seats on /benchmarks. A sample account states its figures and is
 * returned unchanged.
 */
export function readStoredAccount(body: unknown): Account {
  const account = accountSchema.parse(body);
  if (!CREATED_ACCOUNT.test(account.id)) return account;
  return { ...account, practiceGroups: [], personas: [], previousHealthScore: null };
}

export function accountType(raw: string): Account["type"] | null {
  return raw === "law_firm" || raw === "in_house" ? raw : null;
}

export function newBlocker(input: {
  id: string;
  accountId: string;
  category: Blocker["category"];
  severity: Blocker["severity"];
  status: Blocker["status"];
  affectedGroup: string;
  reEngagementAction: string;
  workshopFollowUp: string;
}): Blocker {
  return blockerSchema.parse({
    id: input.id,
    accountId: input.accountId,
    category: input.category,
    severity: input.severity,
    status: input.status,
    affectedGroups: [input.affectedGroup],
    reEngagementAction: input.reEngagementAction,
    workshopFollowUp: input.workshopFollowUp,
  });
}

export function blockerCategory(raw: string): Blocker["category"] | null {
  return blockerSchema.shape.category.options.includes(raw as Blocker["category"])
    ? (raw as Blocker["category"])
    : null;
}

export function severity(raw: string): Blocker["severity"] | null {
  return raw === "low" || raw === "medium" || raw === "high" ? raw : null;
}

export function blockerStatus(raw: string): Blocker["status"] | null {
  return raw === "open" || raw === "in_progress" || raw === "resolved" ? raw : null;
}

export function feedbackStatus(raw: string): FeedbackItem["status"] | null {
  return raw === "new" || raw === "triaged" || raw === "shared_with_product" ? raw : null;
}

export function productArea(raw: string): FeedbackItem["productArea"] | null {
  return feedbackItemSchema.shape.productArea.options.includes(raw as FeedbackItem["productArea"])
    ? (raw as FeedbackItem["productArea"])
    : null;
}

export function personaRole(raw: string): FeedbackItem["sourcePersona"] | null {
  return personaSchema.shape.role.options.includes(raw as FeedbackItem["sourcePersona"])
    ? (raw as FeedbackItem["sourcePersona"])
    : null;
}

/** A note the signed-in user recorded. It is not a participant session and it is not a fixture. */
export function newFeedback(input: {
  id: string;
  accountId: string;
  sourcePersona: FeedbackItem["sourcePersona"];
  text: string;
  theme: string;
  productArea: FeedbackItem["productArea"];
  severity: FeedbackItem["severity"];
  status: FeedbackItem["status"];
  approvedOn: string;
}): FeedbackItem {
  return feedbackItemSchema.parse({
    id: input.id,
    origin: {
      kind: "approved_aggregate",
      approvalRef: "tracker-entry",
      approvedOn: input.approvedOn,
      approvedByRole: "Account owner",
    },
    accountId: input.accountId,
    sourcePersona: input.sourcePersona,
    text: input.text,
    theme: input.theme,
    productArea: input.productArea,
    severity: input.severity,
    status: input.status,
  });
}
