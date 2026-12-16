import { sql } from "../db";
import {
  accountSchema,
  blockerSchema,
  feedbackItemSchema,
  type Account,
} from "../schema";
import type { TrackerRecords } from "./context";
import {
  LIMITS,
  accountType,
  blockerCategory,
  blockerStatus,
  feedbackStatus,
  newAccount,
  newBlocker,
  newFeedback,
  personaRole,
  productArea,
  readCount,
  readDate,
  readLabel,
  severity,
  withUsage,
  type TrackerError,
} from "./edit";

const SEED_OWNER = "seed";

export interface ViewerRecords extends TrackerRecords {
  sampleAccountIds: string[];
  sampleBlockerIds: string[];
  sampleFeedbackIds: string[];
}

type StoredRow = { id: string; body: unknown; sample: boolean; account_id?: string };

function jsonValue(value: unknown): unknown {
  if (typeof value === "string") return JSON.parse(value) as unknown;
  return value;
}

function isSample(value: unknown): boolean {
  return value === true || value === "t" || value === "true";
}

function countOf(rows: { count: number | string }[]): number {
  return Number(rows[0]?.count ?? 0);
}

export async function ensureViewer(ownerSub: string): Promise<void> {
  await sql(
    `insert into tracker_accounts (owner_sub, id, body, sample)
     select $1, id, body, true from tracker_accounts where owner_sub = $2
     on conflict (owner_sub, id) do nothing`,
    [ownerSub, SEED_OWNER],
  );
  await sql(
    `insert into tracker_blockers (owner_sub, id, account_id, body, sample)
     select $1, id, account_id, body, true from tracker_blockers where owner_sub = $2
     on conflict (owner_sub, id) do nothing`,
    [ownerSub, SEED_OWNER],
  );
  await sql(
    `insert into tracker_feedback (owner_sub, id, account_id, body, sample)
     select $1, id, account_id, body, true from tracker_feedback where owner_sub = $2
     on conflict (owner_sub, id) do nothing`,
    [ownerSub, SEED_OWNER],
  );
}

export async function readTracker(ownerSub: string): Promise<ViewerRecords> {
  await ensureViewer(ownerSub);
  const accounts = await sql<StoredRow>(
    "select id, body, sample from tracker_accounts where owner_sub = $1 order by id",
    [ownerSub],
  );
  const blockers = await sql<StoredRow>(
    "select id, account_id, body, sample from tracker_blockers where owner_sub = $1 order by id",
    [ownerSub],
  );
  const feedback = await sql<StoredRow>(
    "select id, account_id, body, sample from tracker_feedback where owner_sub = $1 order by id",
    [ownerSub],
  );
  return {
    accounts: accounts.map((row) => accountSchema.parse(jsonValue(row.body))),
    blockers: blockers.map((row) => blockerSchema.parse(jsonValue(row.body))),
    feedback: feedback.map((row) => feedbackItemSchema.parse(jsonValue(row.body))),
    sampleAccountIds: accounts.filter((row) => isSample(row.sample)).map((row) => row.id),
    sampleBlockerIds: blockers.filter((row) => isSample(row.sample)).map((row) => row.id),
    sampleFeedbackIds: feedback.filter((row) => isSample(row.sample)).map((row) => row.id),
  };
}

export type FieldMap = Record<string, string>;

export async function applyTrackerAction(
  ownerSub: string,
  fields: FieldMap,
): Promise<{ ok: true } | { ok: false; error: TrackerError }> {
  await ensureViewer(ownerSub);
  switch (fields.intent) {
    case "create-account":
      return createAccount(ownerSub, fields);
    case "update-account":
      return updateAccount(ownerSub, fields);
    case "create-blocker":
      return createBlocker(ownerSub, fields);
    case "update-blocker":
      return updateBlocker(ownerSub, fields);
    case "create-feedback":
      return createFeedback(ownerSub, fields);
    case "update-feedback":
      return updateFeedback(ownerSub, fields);
    default:
      return { ok: false, error: "invalid" };
  }
}

async function ownedAccount(ownerSub: string, id: string): Promise<Account | null> {
  const rows = await sql<StoredRow>(
    "select id, body, sample from tracker_accounts where owner_sub = $1 and id = $2",
    [ownerSub, id],
  );
  const row = rows[0];
  if (!row) return null;
  return accountSchema.parse(jsonValue(row.body));
}

function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

async function createAccount(ownerSub: string, fields: FieldMap) {
  const name = readLabel(fields.name ?? "");
  const type = accountType(fields.type ?? "");
  const seats = readCount(fields.seats ?? "", 1, LIMITS.seats);
  const activeUsers = readCount(fields.activeUsers ?? "", 0, LIMITS.seats);
  const renewalDate = readDate(fields.renewalDate ?? "");
  if (!name || !type || seats === null || activeUsers === null || !renewalDate) return { ok: false as const, error: "invalid" as const };
  const count = countOf(await sql("select count(*)::int as count from tracker_accounts where owner_sub = $1", [ownerSub]));
  if (count >= LIMITS.accounts) return { ok: false as const, error: "limit" as const };
  const account = newAccount({ id: newId("acct"), name, type, seats, activeUsers, renewalDate });
  await sql(
    "insert into tracker_accounts (owner_sub, id, body, sample) values ($1, $2, $3::jsonb, false)",
    [ownerSub, account.id, JSON.stringify(account)],
  );
  return { ok: true as const };
}

async function updateAccount(ownerSub: string, fields: FieldMap) {
  const current = await ownedAccount(ownerSub, fields.id ?? "");
  if (!current) return { ok: false as const, error: "forbidden" as const };
  const name = readLabel(fields.name ?? "");
  const type = accountType(fields.type ?? "");
  const seats = readCount(fields.seats ?? "", 1, LIMITS.seats);
  const activeUsers = readCount(fields.activeUsers ?? "", 0, LIMITS.seats);
  const renewalDate = readDate(fields.renewalDate ?? "");
  if (!name || !type || seats === null || activeUsers === null || !renewalDate) return { ok: false as const, error: "invalid" as const };
  const account = withUsage(current, { name, type, seats, activeUsers, renewalDate });
  const rows = await sql<{ id: string }>(
    "update tracker_accounts set body = $3::jsonb, sample = false, updated_at = now() where owner_sub = $1 and id = $2 returning id",
    [ownerSub, account.id, JSON.stringify(account)],
  );
  return rows.length === 1 ? { ok: true as const } : { ok: false as const, error: "forbidden" as const };
}

async function createBlocker(ownerSub: string, fields: FieldMap) {
  const account = await ownedAccount(ownerSub, fields.accountId ?? "");
  if (!account) return { ok: false as const, error: "forbidden" as const };
  const category = blockerCategory(fields.category ?? "");
  const level = severity(fields.severity ?? "");
  const status = blockerStatus(fields.status ?? "");
  const action = readLabel(fields.reEngagementAction ?? "", LIMITS.text);
  const followUp = readLabel(fields.workshopFollowUp ?? "", LIMITS.text);
  if (!category || !level || !status || !action || !followUp) return { ok: false as const, error: "invalid" as const };
  const count = countOf(await sql("select count(*)::int as count from tracker_blockers where owner_sub = $1", [ownerSub]));
  if (count >= LIMITS.blockers) return { ok: false as const, error: "limit" as const };
  const requested = fields.affectedGroup ?? "";
  const affectedGroup = account.practiceGroups.some((group) => group.name === requested)
    ? requested
    : (account.practiceGroups[0]?.name ?? "Corporate");
  const blocker = newBlocker({
    id: newId("blk"),
    accountId: account.id,
    category,
    severity: level,
    status,
    affectedGroup,
    reEngagementAction: action,
    workshopFollowUp: followUp,
  });
  await sql(
    "insert into tracker_blockers (owner_sub, id, account_id, body, sample) values ($1, $2, $3, $4::jsonb, false)",
    [ownerSub, blocker.id, blocker.accountId, JSON.stringify(blocker)],
  );
  return { ok: true as const };
}

async function updateBlocker(ownerSub: string, fields: FieldMap) {
  const status = blockerStatus(fields.status ?? "");
  if (!status) return { ok: false as const, error: "invalid" as const };
  const rows = await sql<StoredRow>(
    "select id, body, sample from tracker_blockers where owner_sub = $1 and id = $2",
    [ownerSub, fields.id ?? ""],
  );
  const row = rows[0];
  if (!row) return { ok: false as const, error: "forbidden" as const };
  const blocker = blockerSchema.parse({ ...blockerSchema.parse(jsonValue(row.body)), status });
  const updated = await sql<{ id: string }>(
    "update tracker_blockers set body = $3::jsonb, sample = false, updated_at = now() where owner_sub = $1 and id = $2 returning id",
    [ownerSub, blocker.id, JSON.stringify(blocker)],
  );
  return updated.length === 1 ? { ok: true as const } : { ok: false as const, error: "forbidden" as const };
}

async function createFeedback(ownerSub: string, fields: FieldMap) {
  const account = await ownedAccount(ownerSub, fields.accountId ?? "");
  if (!account) return { ok: false as const, error: "forbidden" as const };
  const role = personaRole(fields.sourcePersona ?? "");
  const text = readLabel(fields.text ?? "", LIMITS.text);
  const theme = readLabel(fields.theme ?? "");
  const area = productArea(fields.productArea ?? "");
  const level = severity(fields.severity ?? "");
  const status = feedbackStatus(fields.status ?? "");
  const approvedOn = new Date().toISOString().slice(0, 10);
  if (!role || !text || !theme || !area || !level || !status) return { ok: false as const, error: "invalid" as const };
  const count = countOf(await sql("select count(*)::int as count from tracker_feedback where owner_sub = $1", [ownerSub]));
  if (count >= LIMITS.feedback) return { ok: false as const, error: "limit" as const };
  const item = newFeedback({
    id: newId("fb"),
    accountId: account.id,
    sourcePersona: role,
    text,
    theme,
    productArea: area,
    severity: level,
    status,
    approvedOn,
  });
  await sql(
    "insert into tracker_feedback (owner_sub, id, account_id, body, sample) values ($1, $2, $3, $4::jsonb, false)",
    [ownerSub, item.id, item.accountId, JSON.stringify(item)],
  );
  return { ok: true as const };
}

async function updateFeedback(ownerSub: string, fields: FieldMap) {
  const status = feedbackStatus(fields.status ?? "");
  if (!status) return { ok: false as const, error: "invalid" as const };
  const rows = await sql<StoredRow>(
    "select id, body, sample from tracker_feedback where owner_sub = $1 and id = $2",
    [ownerSub, fields.id ?? ""],
  );
  const row = rows[0];
  if (!row) return { ok: false as const, error: "forbidden" as const };
  const current = feedbackItemSchema.parse(jsonValue(row.body));
  const item = feedbackItemSchema.parse({ ...current, status });
  const updated = await sql<{ id: string }>(
    "update tracker_feedback set body = $3::jsonb, sample = false, updated_at = now() where owner_sub = $1 and id = $2 returning id",
    [ownerSub, item.id, JSON.stringify(item)],
  );
  return updated.length === 1 ? { ok: true as const } : { ok: false as const, error: "forbidden" as const };
}
