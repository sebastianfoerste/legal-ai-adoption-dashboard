// Offline import of a usage-log CSV export as legal-workflow.event.v1 events:
//   pnpm telemetry:import <export.csv> <events.json> [--skip-rejected] [--overwrite]
// The column mapping is documented in docs/TELEMETRY_IMPORT.md.
//
// A rejected row stops the import and nothing is written, because a file that is missing rows
// would understate every count. --skip-rejected writes the other rows and still lists them.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { formatEvents, importUsageLog, UsageLogError } from "./usage-log-adapter.mjs";

const USAGE = "usage: pnpm telemetry:import <export.csv> <events.json> [--skip-rejected] [--overwrite]";

function fail(message, code = 1) {
  console.error(message);
  process.exit(code);
}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: { "skip-rejected": { type: "boolean" }, overwrite: { type: "boolean" } },
    });
  } catch (error) {
    return fail(`${error.message}\n${USAGE}`, 2);
  }
}

const { positionals, values } = readArguments();
if (positionals.length !== 2) fail(USAGE, 2);
const [input, output] = positionals.map((path) => resolve(path));
if (input === output) fail("the output would replace the export; give it another path", 2);
if (existsSync(output) && !values.overwrite) fail(`${positionals[1]} exists; add --overwrite to replace it`, 2);

function runImport() {
  try {
    return importUsageLog(readFileSync(input, "utf8"));
  } catch (error) {
    if (error instanceof UsageLogError) return fail(`not a usable usage log: ${error.message}`);
    return fail(`cannot read ${positionals[0]}: ${error.code ?? error.message}`);
  }
}

const { events, rejected, notRecorded, ignoredColumns } = runImport();
if (rejected.length > 0) {
  console.error(`rejected ${rejected.length} of ${events.length + rejected.length} rows:`);
  for (const { line, reasons } of rejected) console.error(`- line ${line}: ${reasons.join("; ")}`);
}
if (rejected.length > 0 && !values["skip-rejected"]) {
  fail("nothing written. Correct the export, or add --skip-rejected to import the other rows.");
}
if (events.length === 0) fail("nothing written: no row could be imported");

writeFileSync(output, formatEvents(events));
console.log(`wrote ${events.length} synthetic events to ${positionals[1]}`);
const gaps = Object.entries(notRecorded).filter(([, count]) => count > 0);
if (gaps.length > 0) {
  console.log(
    `not recorded, kept as unknown: ${gaps.map(([column, count]) => `${column} on ${count} of ${events.length}`).join(", ")}`,
  );
}
if (ignoredColumns.length > 0) console.log(`columns outside the mapping, left out: ${ignoredColumns.join(", ")}`);
console.log(`check the file with: pnpm telemetry:validate ${positionals[1]}`);
