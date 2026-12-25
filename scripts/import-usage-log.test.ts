import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { workflowGovernanceSnapshot } from "../lib/workflow-governance";
import { parseWorkflowEvents, workflowEventTypes, WorkflowEventSchema } from "../packages/legal-workflow-contract/src/index";
import {
  COLUMNS,
  EVENT_TYPES,
  formatEvents,
  importUsageLog,
  isIdentifyingColumn,
  parseCsv,
  PRACTICE_GROUPS,
  REVIEWER_ROLES,
  STATUSES,
} from "./usage-log-adapter.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const read = (path: string) => readFileSync(join(ROOT, path), "utf8");

const BASE: Record<string, string> = {
  event_id: "log-1",
  timestamp: "2026-07-06T08:00:00Z",
  app: "contract-review",
  feature: "issues-list",
  action: "approved",
  status: "approved",
  synthetic: "true",
};
/** A CSV with one row per record; every record takes the base values it does not override. */
function csv(...records: Record<string, string>[]): string {
  const columns = [...new Set([BASE, ...records].flatMap((record) => Object.keys(record)))];
  const quote = (cell: string) => (/[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell);
  const line = (cells: string[]) => cells.map(quote).join(",");
  const rows = records.map((record) => line(columns.map((column) => ({ ...BASE, ...record })[column] ?? "")));
  return `${[line(columns), ...rows].join("\n")}\n`;
}
const only = (record: Record<string, string>) => importUsageLog(csv(record));
const reasons = (record: Record<string, string>) => only(record).rejected.flatMap((row) => row.reasons).join("; ");

describe("the mapping and the contract", () => {
  it("maps to fields the contract has, and to every one of them", () => {
    const mapped = [...COLUMNS.map((entry) => entry.field), "schema", "synthetic"].sort();
    expect(mapped).toEqual(Object.keys(WorkflowEventSchema.shape).sort());
    expect(EVENT_TYPES).toEqual([...workflowEventTypes]);
  });

  it("lists every status, role and practice group the committed events use", () => {
    const events = parseWorkflowEvents(JSON.parse(read("data/legal-workflow-events.json")));
    for (const event of events) {
      expect(STATUSES).toContain(event.status);
      if (event.reviewerRole) expect(REVIEWER_ROLES).toContain(event.reviewerRole);
      if (event.practiceGroup) expect(PRACTICE_GROUPS).toContain(event.practiceGroup);
    }
  });

  it("documents every column", () => {
    const guide = read("docs/TELEMETRY_IMPORT.md");
    for (const { column, field } of COLUMNS) expect(guide).toMatch(new RegExp(`\\| \`${column}\` \\| \`${field}\` \\|`));
    for (const label of [...STATUSES, ...REVIEWER_ROLES, ...PRACTICE_GROUPS]) expect(guide).toContain(label);
  });

  it("imports a full row with units and time zone converted", () => {
    const { events, rejected } = only({
      timestamp: "2026-07-06T10:20:30.5+02:00", action: "Review Started", status: "review required",
      duration_minutes: "12.5", time_saved_minutes: "35", reviewer_role: "In-house counsel", workflow_version: "2",
      run_id: "run-1", product: "review-assistant", practice_group: "corporate", resource_count: "3",
      expires_at: "2026-08-06T00:00:00Z", guest_access: "TRUE", access_review_due_at: "2026-07-20T00:00Z",
    });
    expect(rejected).toEqual([]);
    expect(parseWorkflowEvents(events)).toEqual([
      {
        schema: "legal-workflow.event.v1", id: "log-1", occurredAt: "2026-07-06T08:20:30.500Z", appId: "contract-review",
        featureId: "issues-list", eventType: "review_started", status: "review_required", durationMs: 750_000,
        timeSavedMs: 2_100_000, reviewerRole: "in_house_counsel", workflowVersion: 2, workflowRunId: "run-1",
        productId: "review-assistant", practiceGroup: "Corporate", resourceCount: 3, expiresAt: "2026-08-06T00:00:00Z",
        guestAccess: true, accessReviewDueAt: "2026-07-20T00:00:00Z", synthetic: true,
      },
    ]);
  });
});

describe("unknown is not zero", () => {
  const OPTIONAL = COLUMNS.filter((entry) => !entry.required && entry.column !== "status");

  it.each(["", " ", "-", "unknown", "N/A", "null", "not captured"])("leaves out a value recorded as %j", (mark) => {
    const { events, notRecorded } = only(Object.fromEntries(OPTIONAL.map((entry) => [entry.column, mark])));
    for (const { column, field } of OPTIONAL) {
      expect(events[0]).not.toHaveProperty(field);
      expect(notRecorded[column]).toBe(1);
    }
    expect(parseWorkflowEvents(events)).toHaveLength(1);
  });

  it("treats a column the export does not have as not recorded", () => {
    const { events, notRecorded } = only({});
    expect(events[0]).not.toHaveProperty("timeSavedMs");
    expect(notRecorded.time_saved_minutes).toBe(1);
  });

  it("keeps a real zero", () => {
    const { events, notRecorded } = only({ duration_minutes: "0", time_saved_minutes: "0.0", resource_count: "0", guest_access: "false" });
    expect(events[0]).toMatchObject({ durationMs: 0, timeSavedMs: 0, resourceCount: 0, guestAccess: false });
    expect(notRecorded).toMatchObject({ duration_minutes: 0, time_saved_minutes: 0, resource_count: 0, guest_access: 0 });
  });

  it("reaches the dashboard's figures as Unknown and as zero", () => {
    const saved = (minutes: string) =>
      workflowGovernanceSnapshot(parseWorkflowEvents(only({ time_saved_minutes: minutes }).events)).workflowAnalytics.timeSavedMinutes;
    expect(saved("")).toBeNull();
    expect(saved("0")).toBe(0);
  });

  it("states a missing status as unknown, because the contract requires one", () => {
    const { events, notRecorded } = only({ status: "" });
    expect(events[0].status).toBe("unknown");
    expect(notRecorded.status).toBe(1);
  });

  it.each(["event_id", "timestamp", "app", "feature", "action"])("rejects a row without %s instead of inventing one", (column) => {
    expect(reasons({ [column]: "" })).toBe(`${column} is not recorded`);
  });

  it("never rounds a small duration to zero", () => {
    expect(only({ duration_minutes: "0.001" }).events[0].durationMs).toBe(60);
    expect(reasons({ duration_minutes: "0.000001" })).toContain("duration_minutes is not a number of minutes");
  });

  // Read as unknown or as zero, each of these would hide a fault in the export.
  it.each([
    ["duration_minutes", "12,5"], ["duration_minutes", "-5"], ["time_saved_minutes", "about 10"], ["time_saved_minutes", "none"],
    ["workflow_version", "0"], ["workflow_version", "v2"], ["resource_count", "1.5"], ["guest_access", "maybe"],
    ["timestamp", "2026-07-06T08:00:00"], ["timestamp", "2026-02-30T08:00:00Z"], ["timestamp", "2026-07-06T24:00:00Z"],
    ["timestamp", "06.07.2026 08:00"], ["expires_at", "2026-08-06"], ["action", "deleted"], ["status", "waiting"],
  ])("rejects an unreadable %s (%s)", (column, value) => {
    const result = only({ [column]: value });
    expect(result.events).toEqual([]);
    expect(result.rejected[0].reasons).toHaveLength(1);
    expect(result.rejected[0].reasons[0]).toMatch(new RegExp(`^${column} is `));
  });
});

describe("direct identifiers", () => {
  it.each([
    "name", "Full Name", "first_name", "email", "E-Mail", "user_email", "user", "userName", "User ID", "reviewer", "reviewerName",
    "assigned_lawyer", "client", "Client Name", "matter_id", "employer", "firm", "contactDetails", "recordingUrl", "phone number",
    "Benutzer", "Nachname", "Mandant",
  ])("knows the column %j as identifying", (header) => {
    expect(isIdentifyingColumn(header)).toBe(true);
  });

  it.each([...COLUMNS.map((entry) => entry.column), "synthetic", "app_name", "user_role", "client_count", "region"])(
    "does not take the column %j for one",
    (header) => {
      expect(isIdentifyingColumn(header)).toBe(false);
    },
  );

  it("rejects a row with a value in an identifying column and keeps one without", () => {
    const { events, rejected } = importUsageLog(csv({ user: "Person A" }, { event_id: "log-2", user: "" }));
    expect(events.map((event) => event.id)).toEqual(["log-2"]);
    expect(rejected).toEqual([{ line: 2, reasons: ["column 8 holds direct identifiers; remove it from the export"] }]);
  });

  it.each([
    ["an email address", "person-a@example.com"],
    ["a web address", "https://example.com/profile"],
    ["a phone number", "+00 000 0000000"],
    ["a company legal form", "Sample GmbH"],
    ["a personal title before a name", "Dr. Sample"],
  ])("rejects a row with %s in any column, mapped or not", (what, value) => {
    expect(reasons({ remarks: `see ${value}` })).toBe(`column 8 contains ${what}`);
    expect(reasons({ app: value })).toContain(`column 3 contains ${what}`);
  });

  it("rejects a plain name where a fixed label belongs", () => {
    expect(reasons({ reviewer_role: "Annotator A" })).toBe("reviewer_role is not a listed role label");
    expect(reasons({ practice_group: "Annotator A" })).toBe("practice_group is not a listed practice group");
    expect(reasons({ status: "waiting for Annotator A" })).toBe("status is not a listed status");
    expect(reasons({ run_id: "Annotator A" })).toContain("run_id is not an identifier");
  });

  it("never repeats a rejected value or an unlisted header", () => {
    const result = importUsageLog(csv({ user: "Person A", reviewer_role: "Annotator B", app: "person-c@example.com", "Annotator D": "x" }));
    expect(JSON.stringify(result.rejected)).not.toMatch(/Person A|Annotator|example\.com/);
    expect(result.ignoredColumns).toEqual([10]);
  });
});

describe("synthetic events only", () => {
  it("does not mark a row synthetic that does not say so", () => {
    for (const synthetic of ["", "false", "no"]) {
      expect(reasons({ synthetic })).toBe("synthetic is not true; the contract accepts synthetic events only");
    }
  });

  it("refuses an export without the column", () => {
    expect(() => importUsageLog("event_id,timestamp,app,feature,action\nlog-1,2026-07-06T08:00:00Z,a,b,approved\n")).toThrow(
      "missing column: synthetic",
    );
  });
});

describe("reading the file", () => {
  it("reads quotes, line breaks in a cell, CRLF, a byte-order mark and blank lines", () => {
    expect(parseCsv('\uFEFFa,b\r\n"1,""x""","two\nlines"\r\n\r\n3,')).toEqual([
      { line: 1, cells: ["a", "b"] },
      { line: 2, cells: ['1,"x"', "two\nlines"] },
      { line: 5, cells: ["3", ""] },
    ]);
  });

  it("rejects a repeated event id, so no event counts twice", () => {
    const { events, rejected } = importUsageLog(csv({}, {}));
    expect(events).toHaveLength(1);
    expect(rejected).toEqual([{ line: 3, reasons: ["event_id repeats an earlier row"] }]);
  });

  it("rejects a row with too few or too many cells", () => {
    const { rejected } = importUsageLog(`${csv({})}log-2,2026-07-06T08:00:00Z\n`);
    expect(rejected).toEqual([{ line: 3, reasons: ["has 2 cells, the header has 7"] }]);
  });

  it.each([
    ["an empty file", "", "empty"],
    ["a header alone", csv({}).split("\n")[0], "no rows"],
    ["semicolons", csv({}).replaceAll(",", ";"), "not semicolons"],
    ["a column given twice", csv({}).replace("status", "app"), "column given twice: app"],
    ["an open quote", `${csv({})}"log-2`, "line 3: a quoted cell is not closed"],
    ["a stray quote", `${csv({})}log"2`, "line 3: a quote is out of place"],
  ])("refuses %s", (_what, text, message) => {
    expect(() => importUsageLog(text)).toThrow(message);
  });
});

describe("the commands", () => {
  const dir = mkdtempSync(join(tmpdir(), "usage-log-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const run = (script: string, ...args: string[]) => spawnSync("node", [`scripts/${script}`, ...args], { cwd: ROOT, encoding: "utf8" });
  const write = (name: string, text: string) => {
    writeFileSync(join(dir, name), text);
    return join(dir, name);
  };

  it("turns the example export into the committed events, which pass telemetry:validate", () => {
    const out = join(dir, "example.json");
    const imported = run("import-usage-log.mjs", "examples/usage-log.csv", out);
    expect(imported.status, imported.stderr).toBe(0);
    expect(imported.stdout).toContain("time_saved_minutes on 8 of 10");
    expect(readFileSync(out, "utf8")).toBe(read("examples/usage-log-events.json"));
    const validated = run("validate-telemetry.mjs", out);
    expect(validated.stdout.trim()).toBe("validated 10 synthetic legal workflow events");
    expect(parseWorkflowEvents(JSON.parse(readFileSync(out, "utf8")))).toHaveLength(10);
  });

  it("validates the committed events without an argument, and fails on a file that breaks the contract", () => {
    expect(run("validate-telemetry.mjs").stdout.trim()).toBe("validated 12 synthetic legal workflow events");
    const real = formatEvents(only({}).events.map((event) => ({ ...event, synthetic: false })));
    expect(run("validate-telemetry.mjs", write("real.json", real)).status).toBe(1);
  });

  it("writes nothing when a row is rejected, unless told to skip it", () => {
    const input = write("mixed.csv", csv({}, { event_id: "log-2", reviewer_role: "Annotator A" }));
    const out = join(dir, "mixed.json");
    const stopped = run("import-usage-log.mjs", input, out);
    expect(stopped.status).toBe(1);
    expect(stopped.stderr).toContain("rejected 1 of 2 rows:\n- line 3: reviewer_role is not a listed role label");
    expect(existsSync(out)).toBe(false);

    const skipped = run("import-usage-log.mjs", input, out, "--skip-rejected");
    expect(skipped.status).toBe(0);
    expect(skipped.stderr).toContain("rejected 1 of 2 rows");
    expect(JSON.parse(readFileSync(out, "utf8"))).toHaveLength(1);
  });

  it("replaces a file only when asked, and never the export itself", () => {
    const input = write("again.csv", csv({}));
    const out = write("again.json", "kept");
    expect(run("import-usage-log.mjs", input, out).status).toBe(2);
    expect(readFileSync(out, "utf8")).toBe("kept");
    expect(run("import-usage-log.mjs", input, out, "--overwrite").status).toBe(0);
    expect(run("import-usage-log.mjs", input, input, "--overwrite").status).toBe(2);
    expect(readFileSync(input, "utf8")).toBe(csv({}));
  });

  it("uses no network module", () => {
    for (const file of ["scripts/usage-log-adapter.mjs", "scripts/import-usage-log.mjs"]) {
      const imports = [...read(file).matchAll(/from "([^"]+)"/g)].map(([, target]) => target);
      expect(imports.filter((target) => !["node:fs", "node:path", "node:util", "./usage-log-adapter.mjs"].includes(target))).toEqual([]);
      expect(read(file)).not.toMatch(/\bfetch\(/);
    }
  });
});
