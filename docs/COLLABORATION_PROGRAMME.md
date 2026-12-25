# Review-workspace programme

`legal-workflow.event.v1` is a strict synthetic telemetry contract. Unknown keys, raw document text, prompts, legal conclusions, client identifiers and source passages are rejected because they are outside the allowlist.

The telemetry snapshot (`lib/workflow-governance.ts`) covers workflow starts and completion, product and practice adoption, review timing, comment resolution, reopen and lock contention, reviewer coverage, source verification, guest sharing, expiry, revocation and overdue access review. It adds up the time saved that events record. Recording it is optional, the total is Unknown when no event has a value, and `/value` shows it per app with the number of events that record it. Averages and rates without a recorded value are Unknown. Metric definitions and source event records remain visible.

A usage-log export in CSV form becomes events of this contract through the [offline import](TELEMETRY_IMPORT.md).

Run `make check` and `npm run telemetry:validate`. The fixture is synthetic and the dashboard has no external mutation route.
