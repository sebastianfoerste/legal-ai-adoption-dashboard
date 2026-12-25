# Importing a usage log

An offline adapter that turns a usage-log export in CSV form into `legal-workflow.event.v1`
events, the [telemetry contract](COLLABORATION_PROGRAMME.md) of the dashboard. It reads one
file, writes one file and uses no network.

**Synthetic data only.** The contract accepts synthetic events and nothing else. Every row must
say so in the column `synthetic`. The adapter does not mark a record synthetic that does not
state it, so an export from a real system is refused. Do not add the column to real data.

## Run it

```bash
pnpm telemetry:import examples/usage-log.csv /tmp/events.json
pnpm telemetry:validate /tmp/events.json
```

[`examples/usage-log.csv`](../examples/usage-log.csv) is a synthetic export with ten events and
[`examples/usage-log-events.json`](../examples/usage-log-events.json) is what the adapter makes
of it. `pnpm telemetry:validate` without a path checks `data/legal-workflow-events.json`, the
events the dashboard shows.

| Option | Effect |
| --- | --- |
| none | One rejected row stops the import. Nothing is written and every reason is listed. |
| `--skip-rejected` | Writes the other rows and still lists the rejected ones. Counts then miss those events. |
| `--overwrite` | Replaces an output file that exists |

To show an import in the dashboard, write it to `data/legal-workflow-events.json`. Some tests
state the figures of the committed events and fail until those are restored.

## Column mapping

Comma-separated, UTF-8, one header row, one event per row. Columns may stand in any order.
Capitals do not matter, and a space or hyphen counts as an underscore: `Event ID` is
`event_id`. Rename the columns of an export to these names first.

| Column | Event field | Required | Value |
| --- | --- | --- | --- |
| `event_id` | `id` | yes | Identifier, once per file |
| `timestamp` | `occurredAt` | yes | ISO 8601 with a time zone (`2026-07-01T09:00:00Z` or `+02:00`). Written in UTC. |
| `app` | `appId` | yes | Identifier |
| `feature` | `featureId` | yes | Identifier |
| `action` | `eventType` | yes | An event type of the contract: `workflow_started`, `review_started`, `approved`, `comment_opened`, `comment_resolved`, `lock_conflict`, `source_verified`, `review_reopened`, `share_created`, `share_expired`, `share_revoked`, `workflow_blocked` |
| `status` | `status` | no | `running`, `review_required`, `approved`, `open`, `resolved`, `verified`, `active`, `expired`, `revoked`, `blocked` |
| `duration_minutes` | `durationMs` | no | Minutes, 0 or more, up to three decimals after a point |
| `time_saved_minutes` | `timeSavedMs` | no | Minutes, as above |
| `reviewer_role` | `reviewerRole` | no | `lawyer`, `partner`, `associate`, `psl`, `paralegal`, `specialist`, `editor`, `innovation_lead`, `legal_engineer`, `legal_operations`, `in_house_counsel`, `general_counsel`, `regulatory_counsel` |
| `workflow_version` | `workflowVersion` | no | Whole number, 1 or more |
| `run_id` | `workflowRunId` | no | Identifier |
| `product` | `productId` | no | Identifier |
| `practice_group` | `practiceGroup` | no | Corporate, Finance, Financial Regulation, Litigation, Employment, Tax, Real Estate, Intellectual Property, Data Protection, Competition, Compliance |
| `resource_count` | `resourceCount` | no | Whole number, 0 or more |
| `expires_at` | `expiresAt` | no | As `timestamp` |
| `guest_access` | `guestAccess` | no | `true` or `false` |
| `access_review_due_at` | `accessReviewDueAt` | no | As `timestamp` |
| `synthetic` | `synthetic` | yes | `true` |

An identifier has letters, digits and `. _ : -`, no spaces and at most 100 characters. The
labels are fixed on purpose: free text in these columns is where a name would turn up. A new
label is added in [`scripts/usage-log-adapter.mjs`](../scripts/usage-log-adapter.mjs) and here.

## Unknown is not zero

| In the export | In the event |
| --- | --- |
| Empty cell, `-`, `unknown`, `n/a`, `na`, `null`, `not captured`, `not recorded`, or no such column | The field is left out. The dashboard shows Unknown. The import reports how many events lack each value. |
| The same for `status` | `unknown`, because the contract requires a status. No figure counts it as active or blocked. |
| The same for a required column | The row is rejected. No id, time or type is invented. |
| `0` | 0 |
| A value that cannot be read (`12,5`, `about 10`, `none`, a time without a zone) | The row is rejected. It is neither dropped to unknown nor read as 0. |

`time_saved_minutes` is what the source system claims. The import does not check it.

## Direct identifiers

The contract has no field for a person or a client. The adapter also rejects a row that
carries one, in a mapped column or in any other:

- a value in a column whose header stands for a person, contact details or a client, such as
  `name`, `user_id`, `email`, `reviewer`, `client` or `matter`, or one of the forbidden keys of
  the [private-data boundary](EVIDENCE_LOOP.md);
- a value that matches one of the boundary's patterns: an email address, a web address, a
  phone number, a company legal form, or a title before a name;
- a role, practice group or status that is not on the lists above.

Reasons name the line and the column number, never the value. Other columns outside the mapping
are left out and reported by number.

**What this does not catch.** A name written like an identifier (`a.sample` as a run id) passes,
and so does a plain name in an unlisted column with a neutral header; that column is left out of
the output. `pnpm boundary:check` compares tracked files with the private denylist when
`PRIVATE_RESEARCH_DENYLIST` is set. Read the output before you share it.

The tests are in `scripts/import-usage-log.test.ts`.
