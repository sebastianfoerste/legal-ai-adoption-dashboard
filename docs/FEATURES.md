# Features

The demo path and its main pages first, then the main features with the code behind them. Two synthetic scenarios run through the pages: an account whose stalled adoption was diagnosed and recovered, and a heavily used account where expansion is inappropriate. Research to Change (`/research`) is walked through in the [evidence-loop demonstration](DEMO_GUIDE.md#evidence-loop-demonstration-six-minutes). The [README](../README.md) has the quick start; [how-it-works.md](how-it-works.md) explains the scores and recommendations.

## Demo path

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm test         # the adoption health score and data layer are unit-tested
```

Pages:

1. **Account Health** (`/`): a portfolio overview strip (accounts by band, accounts whose expansion evidence is met, open high-severity blockers), then per-account health with a score breakdown, the review recommendation, practice groups, persona adoption, and the weekly-active trend.
2. **Account detail** (`/accounts/[id]`): expansion readiness with supporting and missing evidence, the renewal decision aid, adoption over time, customer value and the account's interventions.
3. **Customer review** (`/accounts/[id]/review`): the seven-section review report; `/insights/report?account=<id>` downloads it as Markdown.
4. **Adoption Blockers** (`/blockers`): open blockers by category, worst first, each with a re-engagement action and a workshop follow-up.
5. **Product Feedback Queue** (`/feedback`): user friction routed to product areas, with a triage pipeline.
6. **Interventions** (`/interventions`): every intervention by stage: proposed, underway, completed and not evaluated, evaluated.
7. **Manager Decisions** (`/manager`): why each account receives attention, specialist assignments against capacity and complexity, overdue commitments, escalations, coaching actions and expansion readiness across accounts.
8. **Adoption Cockpit review summary** (`/`): synthetic product-surface coverage, review gates, deck package readiness and blocked external action status.
9. **Adoption Insights** (`/insights`): constrained adoption analytics, review-gated capability recommendations, the customer review reports and a filterable leadership report package.
10. **Value Metrics** (`/value`): cost per outcome at a cost rate you enter, time saved per accepted result, and the time saved that workflow events state.

The two scenarios are Stadtwerke Musterstadt (`/accounts/acct-005`, scenario A) and Brightmoor & Associates (`/accounts/acct-004`, scenario B). [docs/DEMO_GUIDE.md](DEMO_GUIDE.md) walks through both in ten minutes.

## Account Health

Portfolio health over synthetic accounts: licence use, usage trend, reviewed output and
open blockers. Feedback routed to Product is displayed and not scored.

Implementation:

1. `app/page.tsx`
2. `lib/health.ts`
3. `lib/portfolio.ts`
4. `lib/data.ts`

## Health-score explanation

On `/accounts/[id]`, "How this score is built" shows each component's points against its
maximum, the configured weights and, when reviewed output is unknown, the weights rescaled
without it. It lists the blocker penalty rule and the band cut-offs. The change since the
last QBR is shown as a number only: the previous breakdown is not stored, so no component is
credited with the move. The score is not an input to expansion and does not predict renewal.

Implementation:

1. `lib/health-explain.ts`
2. `components/HealthExplanation.tsx`

## Adoption Cockpit

`legal-ai-adoption.adoption-cockpit.v1` aggregates local synthetic JSON into active
users, workflow runs, review-table use, draft outputs, verified outputs, blocked
outputs, practice-group usage, power users, peer benchmarks, prompt readiness,
release actions and a draft presentation package.

The same report includes a local review summary for product-surface coverage,
synthetic evidence files, deck readiness and blocked external action status.

All outputs remain synthetic, draft-only and account-owner reviewed before any
renewal, expansion or client-facing use.

Implementation:

1. `lib/adoption-cockpit.ts`
2. `lib/adoption-cockpit.test.ts`
3. `app/page.tsx`
4. `data/workflows.json`

## Intervention tracking

Each intervention records the account, the affected workflow or practice group, the
observed problem, supporting evidence, a hypothesis, the assigned specialist, the action,
dates, the expected result, follow-up observations and the outcome. The stage (proposed,
underway, completed, evaluated) is derived from the record. A completed action is not a
success until it is evaluated.

Implementation:

1. `lib/engagement/interventions.ts`
2. `app/interventions/page.tsx`
3. `components/engagement/InterventionCard.tsx`
4. `data/interventions.json`

## Adoption over time

Per-workflow series in four-week reporting periods: licensed, eligible and active users,
activation, repeat use, completed workflows and drop-off after training. Each rate shows
numerator and denominator. Uncaptured counts are unknown. Rates on fewer than ten users
and rates in an unfinished period carry a caveat.

Implementation:

1. `lib/engagement/adoption-trend.ts`
2. `components/engagement/AdoptionTrendTable.tsx`
3. `data/adoption-periods.json`

## Charts

Activation and repeat use per period, the weekly-active trend and specialist capacity are
SVG drawn on the server, with no client JavaScript. Each chart has a title, a description
listing every value and a visually hidden table. A value that was not captured is a dashed
grey gap labelled Unknown, never a zero bar; a true zero is a violet baseline mark; an
incomplete period is a light violet bar with a solid edge. Only Unknown is dashed and grey. See [ADR 0001](adr/0001-charts.md).

Implementation:

1. `lib/charts.ts`
2. `components/charts/BarChart.tsx`
3. `components/charts/Meter.tsx`

## Seat use

On `/accounts/[id]`, a table counts the seats without an active user in the latest week and in
the first week of the series, per practice group and for the account ("32 of 40 seats").
Whether an idle seat was never used or has lapsed needs a last-activity date per seat, which
is not captured, so that column reads Unknown. Idle seats are context for the account owner,
not a seat-removal recommendation and not an input to expansion or renewal.

Implementation:

1. `lib/seat-use.ts`
2. `components/SeatUse.tsx`

## Practice-group usage export

`/accounts/<id>/usage.csv` downloads one row per practice group: seats, active users, seat
utilisation, queries per week and each weekly active-user count. The window is stated in
every row as the weeks ending on the as-of date; the synthetic counts are undated, so no
calendar quarter is claimed. A missing value is an empty cell. The file name starts with
`synthetic-` and every row is a draft for account-owner review.

Implementation:

1. `lib/exports/practice-group-usage.ts`
2. `app/accounts/[id]/usage.csv/route.ts`

## Window and lag

Beside each panel of counts, one line says which window the counts cover and how late they
arrive: active users are the week ending on the as-of date, the weekly trend is the series
ending then, workflow runs total that series and persona adoption covers 30 days. Counts the
data states without a window read "window not captured". No capture delay is recorded, so
the lag reads "not captured", never 0. The CSVs carry the active-user week and an empty lag
column.

Implementation:

1. `lib/count-windows.ts`
2. `components/CountWindows.tsx`

## Customer value

Baseline and follow-up time to an acceptable completed result (producing, human review,
correction), quality failures and rework. The observed change is separated from the
assumption that the intervention caused it. A financial illustration is calculated only
when value was observed and prints its formula and assumptions.

Every median states the number of values behind it and, from ten values, the 75th percentile.
The median active time per accepted result adds the 25th percentile and the range. The spread
does not enter the verdict and no significance test is run.

Implementation:

1. `lib/engagement/value.ts`
2. `components/engagement/ValuePanel.tsx` and `components/engagement/SpreadNote.tsx`
3. `data/value-measurements.json`

## Value metrics

`/value` lists, for every account with a value measurement, the cost of active time per
accepted result and the change in the median active time per accepted result, before and after.
You enter the cost rate; none is suggested or stored, and without one every cost reads Unknown
with the reason. A cost behind an incomplete time record reads "at least". Time saved stands
beside the verdict, so a faster result of lower quality does not read as a gain. Accounts
without a measurement are named. The time saved that workflow events state is listed apart, per
app, with the number of events that state it. The
[measurement dictionary](MEASUREMENT_DICTIONARY.md) (section 3) has the definitions.

Implementation:

1. `lib/engagement/value-metrics.ts` and `recordedTimeSaved` in `lib/workflow-governance.ts`
2. `components/engagement/ValueMetricsTables.tsx`
3. `app/value/page.tsx`

## Usage-log import

`pnpm telemetry:import <export.csv> <events.json>` maps a usage-log CSV to
`legal-workflow.event.v1` events, offline. A value that was not recorded stays unknown, a row
with a direct identifier or an unreadable value is rejected with its line number, and every row
must state that it is synthetic. The column mapping is in
[TELEMETRY_IMPORT.md](TELEMETRY_IMPORT.md).

Implementation:

1. `scripts/usage-log-adapter.mjs` and `scripts/import-usage-log.mjs`
2. `scripts/import-usage-log.test.ts`
3. `examples/usage-log.csv` and `examples/usage-log-events.json`

## Manager decisions

Specialist assignments, capacity assumptions, account complexity, overdue commitments,
escalations and coaching actions. Each account lists the recorded reasons it receives
attention. Specialists are shown in roster order without a score.

Implementation:

1. `lib/engagement/manager.ts`
2. `lib/engagement/capacity.ts`
3. `lib/engagement/attention-order.ts`
4. `app/manager/page.tsx`
5. `data/team.json`, `data/engagements.json`

## Expansion readiness and renewal decision aid

Six criteria per account (demonstrated workflow value, sustained use, unresolved blockers,
customer demand, sponsor support, delivery capacity), each met, not met or unknown, with
supporting and missing evidence and a recommendation to expand, continue, adjust or pause.
The renewal panel lists signals and a review priority and outputs no probability.

Implementation:

1. `lib/engagement/expansion.ts`
2. `lib/engagement/renewal.ts`
3. `components/engagement/ExpansionPanel.tsx`

## Customer review report

Objectives, adoption trends, intervention outcomes, quality evidence, unresolved problems,
a reasoned recommendation, owners and next review dates. Rendered at
`/accounts/[id]/review` and served as Markdown at `/insights/report?account=<id>`.

Implementation:

1. `lib/engagement/customer-review.ts`
2. `app/accounts/[id]/review/page.tsx`
3. `app/insights/report/route.ts`

## Adoption Blockers

Open blocker queue by category, severity, re-engagement action and workshop
follow-up.

Implementation:

1. `app/blockers/page.tsx`
2. `lib/actions.ts`
3. `data/blockers.json`

## Product Feedback Queue

Synthetic user friction routed to product areas and product requirements. A Themes table
groups the items: each theme shows how many distinct accounts and persona roles raised it,
out of every account and role in the portfolio ("2 of 5 accounts"). Themes are listed by name,
never ranked by count. Routing is shown as triage only; delivery and outcome come from the
change records whose problems cite the theme's items, and a theme without one reads
"No change record: delivery unknown".

Implementation:

1. `app/feedback/page.tsx`
2. `lib/feedback-themes.ts`
3. `components/FeedbackThemes.tsx`
4. `data/feedback.json`
5. `docs/product-feedback-notes.md`

## Filters and saved views

`/blockers`, `/feedback` and `/interventions` have GET filters, read on the server:
- `/blockers`: account, severity and category.
- `/feedback`: account, severity, product area and routing.
- `/interventions`: account and stage.

A filtered list is a URL, so it can be bookmarked or shared. A value that is not one of a
filter's options is reported as ignored, not matched to an empty list. Filters apply to the
list; summary panels stay portfolio-wide, and each page says so. Named views from
`data/views.json` appear as links on their page and on `/`. There is no owner, specialist or
sort filter, and a health-band view cannot be presented as an expansion list. See
[ADR 0005](adr/0005-saved-views.md).

Implementation:

1. `lib/list-filters.ts`
2. `lib/views.ts` and `data/views.json`
3. `components/ListFilters.tsx` and `components/SavedViewLinks.tsx`

## Practice-group benchmarks

`/benchmarks` compares practice groups across accounts with internal medians. A group with
fewer than 10 active users is named with the reason and its figures are suppressed, and left
out of the medians, because a small cross-account group could single out the people in it.
With fewer than three measured groups no group is banded or compared with the median. The
synthetic Employment group (5 active users) is suppressed. Every group without a band states
its own reasons.

Implementation:

1. `lib/benchmarking.ts`
2. `app/benchmarks/page.tsx`

## Attribution check

"Attributed: 30 of 76 seats" says how many seats belong to a practice group with at least one
workflow in the usage records (`data/workflows.json`). The line and a table stand on
`/benchmarks`, per practice group across accounts, and on `/accounts/[id]`, per practice group
of the account. An account created in the tracker shows the line only. A comparison is not
interpretable when a workflow has more active users than its group has seats, when fewer than
50% of the seats are attributed, or when the seats are not recorded or do not add up. Such a
group gets no band and stays in the medians. A suppressed group is named without figures. The
[measurement dictionary](MEASUREMENT_DICTIONARY.md) (section 2) lists the rules and marks both
thresholds as uncalibrated.

Implementation:

1. `lib/attribution.ts`
2. `components/AttributionCheck.tsx`
3. `lib/attribution.test.ts`, which also checks that the synthetic files agree with each other

## Print and PDF

Any page prints cleanly, and the browser's "Save as PDF" makes the leadership PDF: navigation,
filters and download buttons drop out, tables print in full, and every printed page carries
"Synthetic data. Draft for account-owner review; not legal advice." Checked in Chromium and
Firefox; page numbers print in Chromium only. The customer review says how. No PDF library.
See [ADR 0004](adr/0004-exports.md).

Implementation:

1. `app/globals.css` (`@media print`)
2. `app/layout.tsx` (the print-only notice) and `lib/print.ts`
3. `lib/print.test.ts`

## App shell

A sidebar grouped by job (Portfolio, Adoption signals, Product loop) from the `lg`
breakpoint, a skip link, and pages for errors and unknown addresses (the latter still
returns HTTP 404). Colours are
semantic tokens (`muted`, `link`, `focus`, `chart`, `unknown`) that pass WCAG AA. Headings
take one of six type-scale steps (display, figure, title, heading, label, eyebrow) by role,
and no text is smaller than 12px. See
[ADR 0002](adr/0002-navigation.md) and the [competitive research](research/adaptation-plan.md)
behind these changes.

Implementation:

1. `app/layout.tsx`
2. `lib/navigation.ts`
3. `app/globals.css`
4. `app/error.tsx`, `app/not-found.tsx`
