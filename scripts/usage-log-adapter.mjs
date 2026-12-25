// Maps a usage-log CSV export to legal-workflow.event.v1. Pure and offline: text in, events
// and a report out. The CLI is import-usage-log.mjs; the mapping is documented in
// docs/TELEMETRY_IMPORT.md. No dependencies, like the other scripts.
//
// - Unknown stays unknown: a value that was not recorded is left out of the event, never 0.
// - A row is imported whole or rejected, so an unreadable value is never dropped silently.
// - A row that carries a direct identifier is rejected. Reasons name the line and the column,
//   never the value, so an identifier does not reach a log.
// - The contract accepts synthetic events only. Each row must say so itself: the adapter does
//   not mark a record synthetic that does not state it.
import { readFileSync } from "node:fs";

const read = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));
const contract = read("packages/legal-workflow-contract/schema/legal-workflow.event.v1.schema.json");
const vocabulary = read("packages/evidence-loop-contract/evidence-loop.v1.vocabulary.json");

export const EVENT_TYPES = contract.items.properties.eventType.enum;

// Fixed labels. Free text in these columns is where a person's or a client's name would turn
// up, and a plain name matches no pattern, so anything else is rejected.
export const STATUSES = [
  "running",
  "review_required",
  "approved",
  "open",
  "resolved",
  "verified",
  "active",
  "expired",
  "revoked",
  "blocked",
];
export const REVIEWER_ROLES = [
  "lawyer",
  "partner",
  "associate",
  "psl",
  "paralegal",
  "specialist",
  "editor",
  "innovation_lead",
  "legal_engineer",
  "legal_operations",
  "in_house_counsel",
  "general_counsel",
  "regulatory_counsel",
];
export const PRACTICE_GROUPS = [
  "Corporate",
  "Finance",
  "Financial Regulation",
  "Litigation",
  "Employment",
  "Tax",
  "Real Estate",
  "Intellectual Property",
  "Data Protection",
  "Competition",
  "Compliance",
];

/** A file that cannot be read as a usage log at all. No row is imported. */
export class UsageLogError extends Error {}

// "none" is not on this list: beside a number it could mean zero or not recorded.
const UNKNOWN_MARKS = new Set(["", "-", "unknown", "n/a", "na", "null", "not captured", "not recorded"]);
const isUnknown = (cell) => UNKNOWN_MARKS.has(cell.trim().toLowerCase());

// ------------------------------------------------------------------- reading one value

const ok = (value) => ({ value });
const bad = (problem) => ({ problem });
const label = (text) => text.toLowerCase().replace(/[\s-]+/g, "_");

const identifier = (text) =>
  /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(text)
    ? ok(text)
    : bad("is not an identifier (letters, digits and . _ : - without spaces)");

const oneOf = (allowed, what) => (text) => {
  const match = allowed.find((entry) => label(entry) === label(text));
  return match === undefined ? bad(`is not a listed ${what}`) : ok(match);
};

const integerFrom = (min) => (text) => {
  const value = Number(text);
  return /^\d+$/.test(text) && Number.isSafeInteger(value) && value >= min
    ? ok(value)
    : bad(`is not a whole number of ${min} or more`);
};

// Three decimals at most, so the smallest value above zero is 60 ms and none rounds to zero.
const minutesAsMs = (text) =>
  /^\d{1,7}(\.\d{1,3})?$/.test(text)
    ? ok(Math.round(Number(text) * 60_000))
    : bad("is not a number of minutes (0 or more, a point for decimals, three decimals at most)");

const yesNo = (text) => {
  const value = text.toLowerCase();
  return value === "true" || value === "false" ? ok(value === "true") : bad("is neither true nor false");
};

const TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(?:(Z)|([+-])(\d{2}):(\d{2}))$/i;

/** ISO 8601 with a time zone, returned in UTC. A time without a zone is not guessed. */
function timestamp(text) {
  const match = TIMESTAMP.exec(text);
  if (!match) return bad("is not an ISO 8601 time with a time zone, such as 2026-07-01T09:00:00Z");
  const [, year, month, day, hour, minute, second = "00", fraction = "0", , sign, zoneHour = "0", zoneMinute = "0"] = match;
  const local = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second, +fraction.padEnd(3, "0"));
  // Date.UTC rolls 30 February over into March; a real date comes back unchanged.
  const same = new Date(local).toISOString().startsWith(`${year}-${month}-${day}T${hour}:${minute}:${second}`);
  if (!same || +zoneHour > 14 || +zoneMinute > 59) return bad("is not a real date and time");
  const offset = (+zoneHour * 60 + +zoneMinute) * 60_000 * (sign === "-" ? -1 : 1);
  return ok(new Date(local - offset).toISOString().replace(".000Z", "Z"));
}

// ------------------------------------------------------------------- the column mapping

/**
 * CSV column → event field. `required` columns must exist and hold a value in every row. The
 * contract requires a status, so one that was not recorded is stated as `whenUnknown`; every
 * other missing value is left out of the event.
 */
export const COLUMNS = [
  { column: "event_id", field: "id", required: true, parse: identifier },
  { column: "timestamp", field: "occurredAt", required: true, parse: timestamp },
  { column: "app", field: "appId", required: true, parse: identifier },
  { column: "feature", field: "featureId", required: true, parse: identifier },
  { column: "action", field: "eventType", required: true, parse: oneOf(EVENT_TYPES, "action") },
  { column: "status", field: "status", required: false, whenUnknown: "unknown", parse: oneOf(STATUSES, "status") },
  { column: "duration_minutes", field: "durationMs", required: false, parse: minutesAsMs },
  { column: "time_saved_minutes", field: "timeSavedMs", required: false, parse: minutesAsMs },
  { column: "reviewer_role", field: "reviewerRole", required: false, parse: oneOf(REVIEWER_ROLES, "role label") },
  { column: "workflow_version", field: "workflowVersion", required: false, parse: integerFrom(1) },
  { column: "run_id", field: "workflowRunId", required: false, parse: identifier },
  { column: "product", field: "productId", required: false, parse: identifier },
  { column: "practice_group", field: "practiceGroup", required: false, parse: oneOf(PRACTICE_GROUPS, "practice group") },
  { column: "resource_count", field: "resourceCount", required: false, parse: integerFrom(0) },
  { column: "expires_at", field: "expiresAt", required: false, parse: timestamp },
  { column: "guest_access", field: "guestAccess", required: false, parse: yesNo },
  { column: "access_review_due_at", field: "accessReviewDueAt", required: false, parse: timestamp },
];
/** Every row states that it is synthetic. A real export has no such column and is refused. */
const SYNTHETIC_COLUMN = "synthetic";

// ------------------------------------------------------------------- direct identifiers

const identifierPatterns = vocabulary.identifierPatterns.map(({ label: what, pattern }) => [what, new RegExp(pattern)]);

const words = (header) =>
  header
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
const joined = (header) => words(header).join("");

const FORBIDDEN_COLUMNS = new Set(vocabulary.forbiddenKeys.map(joined));
const IDENTIFYING_WORDS = new Set([
  ...["email", "mail", "phone", "telephone", "mobile", "ip", "login", "surname", "username", "userid"],
  ...["user", "person", "participant", "employee", "reviewer", "approver", "author", "owner", "assignee"],
  ...["lawyer", "attorney", "contact", "client", "customer", "employer", "firm", "company", "matter"],
  // The same in German exports.
  ...["vorname", "nachname", "benutzer", "benutzername", "nutzer", "anwender", "bearbeiter", "mitarbeiter"],
  ...["anwalt", "telefon", "mandant", "mandat", "kunde", "firma", "kanzlei", "akte"],
]);
// "reviewer_role" or "client_count" describes a kind or a number, not a person.
const DESCRIBING_WORDS = new Set(["role", "type", "count"]);

/** Whether a column, by its header, holds names, contact details or ids of people or clients. */
export function isIdentifyingColumn(header) {
  if (FORBIDDEN_COLUMNS.has(joined(header))) return true;
  const parts = words(header);
  if (["first name", "last name", "full name", "display name"].includes(parts.join(" "))) return true;
  return parts.some((word) => IDENTIFYING_WORDS.has(word)) && !DESCRIBING_WORDS.has(parts.at(-1));
}

// ------------------------------------------------------------------- CSV (RFC 4180)

/** Records with the line each one starts on. Blank lines are skipped. */
export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, "");
  const records = [];
  let cells = [];
  let cell = "";
  let state = "start"; // start of a cell | plain | quoted | closed (after a closing quote)
  let line = 1;
  let startedOn = 1;
  const endCell = () => {
    cells.push(cell);
    cell = "";
    state = "start";
  };
  const endRecord = () => {
    endCell();
    if (cells.length > 1 || cells[0].trim() !== "") records.push({ line: startedOn, cells });
    cells = [];
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (state === "quoted") {
      if (char === '"' && source[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (char === '"') state = "closed";
      else {
        cell += char;
        if (char === "\n") line++;
      }
    } else if (char === ",") endCell();
    else if (char === "\n" || (char === "\r" && source[i + 1] === "\n")) {
      if (char === "\r") i++;
      endRecord();
      line++;
      startedOn = line;
    } else if (char === '"' && state === "start") state = "quoted";
    else if (char === '"' || state === "closed") {
      throw new UsageLogError(`line ${line}: a quote is out of place; a cell with quotes is written "like ""this"""`);
    } else {
      cell += char;
      state = "plain";
    }
  }
  if (state === "quoted") throw new UsageLogError(`line ${startedOn}: a quoted cell is not closed`);
  if (cell !== "" || cells.length > 0 || state === "closed") endRecord();
  return records;
}

// ------------------------------------------------------------------- the import

/**
 * @param {string} text the CSV export
 * @returns {{
 *   events: Record<string, unknown>[],
 *   rejected: { line: number, reasons: string[] }[],
 *   notRecorded: Record<string, number>,
 *   ignoredColumns: number[],
 * }} `notRecorded` counts, per column, the imported events without a value. `ignoredColumns`
 * holds positions, counted from 1, because a header can itself be a name.
 */
export function importUsageLog(text) {
  const [header, ...rows] = parseCsv(text);
  if (!header) throw new UsageLogError("the file is empty");
  if (header.cells.length === 1 && header.cells[0].includes(";")) {
    throw new UsageLogError("columns must be separated by commas, not semicolons");
  }
  const headers = header.cells.map((cell) => label(cell.trim()));
  const known = [...COLUMNS.map((entry) => entry.column), SYNTHETIC_COLUMN];
  const twice = known.filter((column) => headers.filter((entry) => entry === column).length > 1);
  if (twice.length > 0) throw new UsageLogError(`column given twice: ${twice.join(", ")}`);
  const missing = [...COLUMNS.filter((entry) => entry.required).map((entry) => entry.column), SYNTHETIC_COLUMN].filter(
    (column) => !headers.includes(column),
  );
  if (missing.length > 0) throw new UsageLogError(`missing column: ${missing.join(", ")}`);
  if (rows.length === 0) throw new UsageLogError("the file has a header and no rows");

  const position = (column) => headers.indexOf(column);
  const identifying = header.cells.flatMap((cell, index) => (isIdentifyingColumn(cell.trim()) ? [index] : []));
  const events = [];
  const rejected = [];
  const notRecorded = Object.fromEntries(COLUMNS.filter((entry) => !entry.required).map((entry) => [entry.column, 0]));
  const seen = new Set();

  for (const { line, cells } of rows) {
    if (cells.length !== headers.length) {
      rejected.push({ line, reasons: [`has ${cells.length} cells, the header has ${headers.length}`] });
      continue;
    }
    const reasons = [];
    for (const index of identifying) {
      if (!isUnknown(cells[index])) reasons.push(`column ${index + 1} holds direct identifiers; remove it from the export`);
    }
    cells.forEach((cell, index) => {
      for (const [what, pattern] of identifierPatterns) {
        if (pattern.test(cell)) reasons.push(`column ${index + 1} contains ${what}`);
      }
    });
    if (cells[position(SYNTHETIC_COLUMN)].trim().toLowerCase() !== "true") {
      reasons.push(`${SYNTHETIC_COLUMN} is not true; the contract accepts synthetic events only`);
    }

    const event = { schema: "legal-workflow.event.v1" };
    const unrecorded = [];
    for (const { column, field, required, whenUnknown, parse } of COLUMNS) {
      const cell = position(column) === -1 ? "" : cells[position(column)].trim();
      if (isUnknown(cell)) {
        if (required) reasons.push(`${column} is not recorded`);
        else unrecorded.push(column);
        if (whenUnknown !== undefined) event[field] = whenUnknown;
        continue;
      }
      const { value, problem } = parse(cell);
      if (problem) reasons.push(`${column} ${problem}`);
      else event[field] = value;
    }
    if (event.id !== undefined && seen.has(event.id)) reasons.push("event_id repeats an earlier row");
    if (event.id !== undefined) seen.add(event.id);

    if (reasons.length > 0) {
      rejected.push({ line, reasons });
      continue;
    }
    event.synthetic = true;
    for (const column of unrecorded) notRecorded[column] += 1;
    events.push(event);
  }

  const ignoredColumns = headers.flatMap((column, index) =>
    known.includes(column) || identifying.includes(index) ? [] : [index + 1],
  );
  return { events, rejected, notRecorded, ignoredColumns };
}

/** One event per line, like data/legal-workflow-events.json. */
export const formatEvents = (events) => `[\n${events.map((event) => `  ${JSON.stringify(event)}`).join(",\n")}\n]\n`;
