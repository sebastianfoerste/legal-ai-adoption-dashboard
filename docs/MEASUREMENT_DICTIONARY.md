# Measurement dictionary

Every measure the dashboard, the feedback pipeline and the research pack report: its
definition, its denominator, what counts as missing, and what it does not show. Thresholds
are uncalibrated judgments and are marked as such.

## 1. Rules that apply everywhere

| Rule | Meaning |
| --- | --- |
| Unknown is not zero | A count that was not captured is `null` and renders as "Unknown". A rate with an unknown side, or a zero denominator, is unknown. So is an average or a total without a recorded value. The number of records found is known, so it may be 0. `lib/unknown-not-zero.test.ts` calls every exported function under `lib/` that returns a figure with missing input and with a real zero, and fails on a new export until it is classified. The one exception is the arithmetic of the health formula (section 7). |
| Unknown is not success | Unknown evidence never produces "expand", "demonstrated", "supported" or a green status. |
| Counts before percentages | Every rate is shown with numerator and denominator. Below 10 in the denominator the percentage is flagged. |
| As-of date | Every view states its as-of date. Default `2026-07-31`, the date the demo fixtures were written for. Override per request with `?asOf=YYYY-MM-DD`, or for the whole server with `ADOPTION_AS_OF`. A malformed query value is ignored and reported; a malformed environment value stops the server. |
| Window and lag | Every panel of counts says which window they cover and how late they arrive (`lib/count-windows.ts`). Active users are the latest week; weekly series end on the as-of date; workflow runs total that series; persona adoption covers 30 days. Where the data states no window (queries per week, workflow active users, review tables, outputs, peer medians) it reads "window not captured". No capture delay is recorded, so lag reads "not captured", never 0. |
| Incomplete period | A reporting period whose last day has not passed on the as-of date. Its counts will still rise. It is shown, flagged, and excluded from sustained use and from objective checks. |
| Observation and interpretation | What was seen or said is recorded apart from what someone concludes from it. The conclusion names its author's role. |

## 2. Adoption (`lib/engagement/adoption-trend.ts`)

Four-week reporting periods, Monday to Sunday.

| Measure | Definition | Denominator | Not the same as |
| --- | --- | --- | --- |
| Licensed users | Seats held in the practice group at period end | none | Eligible users |
| Eligible users | Licensed users whose role includes the workflow | none | Licensed users |
| Activation | Eligible users with at least one run in the period | Eligible users | Repeat use |
| Repeat use | Eligible users with runs in two or more distinct weeks of the period | Eligible users, so the rate cannot rise while the active group shrinks | Activation |
| Accepted workflow completion | Runs that reached a reviewer-accepted result | Runs started in the period | Activity volume |
| Drop-off after training | Members of the training cohort with no run in the period | Size of the training cohort | Churn |
| Sustained use | Repeat use at or above 50% of eligible users in each of the last three complete periods | as repeat use | A good single period |

Activation, repeat use, accepted completion and sustained use are reported separately and
are never combined into one adoption figure. With fewer than three complete periods,
sustained use is unknown; a short observation window leaves it unproven.

Within one account a small cohort is flagged, not hidden. Across accounts, on `/benchmarks`, a
practice group with fewer than 10 active users is suppressed: named, not measured, and left
out of the medians; below three measured groups none is banded.

### Attribution coverage (`lib/attribution.ts`)

Runs, outputs and workflow active users come from the workflow usage records
(`data/workflows.json`). Seats and weekly active users come from the account records. The
attribution check says how many seats the usage records speak for and whether the two sources
agree. It does not read adoption series or time measurements, so an account page can show either
one for a practice group that has no workflow in the usage records.

| Term | Definition |
| --- | --- |
| Attributed seats | Seats of practice groups with at least one workflow in the usage records. A group without one may still be active. |
| Attributed: n of N seats, account page | N is the account's seats |
| Attributed: n of N seats, `/benchmarks` | N is the practice group's seats across all accounts |
| Active users, largest workflow | The highest active-user count of a single workflow. The check does not add users across workflows, because one person may use several. |
| Active users of a group, `/benchmarks` | The sum over the group's workflows. A person who uses several is counted once in each, so the figure can exceed the number of people. The suppression rule above reads this sum. |

| Condition | Result |
| --- | --- |
| A workflow has more active users than its practice group has seats | Not interpretable |
| Fewer than 50% of the seats are attributed (`MIN_ATTRIBUTED_SHARE`) | Not interpretable |
| No seats are recorded, or the practice groups hold more seats than the account | The share is Unknown and the comparison not interpretable |
| A workflow has more active users than the group's latest weekly count | Shown in the table. It decides nothing, because workflow active users carry no window. |

A practice group that is not interpretable gets no band on `/benchmarks`. Its figures stay in
the medians, which this check does not change. The table on `/benchmarks` names a suppressed
group without its seats. For a group without a workflow in the usage records, the latest weekly
counts of the accounts decide whether it has fewer than 10 active users. An account created in
the tracker has no recorded practice group, so its seats count to none. Both thresholds, one
workflow above the group's seats and 50% of the seats, are judgments and are not calibrated
against observed data.

Caveats attached to a rate: `small_cohort` (denominator below 10), `incomplete_period`,
`cohort_changed` (the number of eligible users differs from the previous period, so the two
rates describe different groups).

Workshop attendance, satisfaction ratings and licence counts are not adoption measures and
are not stored as such.

## 3. Time to an acceptable result (`lib/engagement/value.ts`)

The unit of observation is one **attempt** at the task (`taskObservationSchema`).

| Field | Definition |
| --- | --- |
| `status` | `accepted` (reached a result the responsible lawyer accepted), `abandoned` (given up before review finished), `rejected` (reviewed and not accepted) |
| `activeMinutes.producing` | Hands-on time to the first output |
| `activeMinutes.humanReview` | Hands-on review time by the responsible lawyer |
| `activeMinutes.correction` | Hands-on time correcting the output |
| `waitingMinutes` | Time the task sat in a queue between steps. Not effort. |
| `elapsedMinutes` | Start to acceptance or abandonment, waiting included |
| `reworked` | Sent back at least once before acceptance |
| `qualityFailure` | Material error found at or after sign-off |

| Measure | Definition | Denominator |
| --- | --- | --- |
| Task total | producing + review + correction for one task. Unknown if any of the three is missing. | none |
| **Median active time per accepted result** | Median of the task totals of accepted attempts | Accepted attempts with a complete time record |
| Component medians | Median of each step on its own. Shown for diagnosis. They need not add up to the median above. | Accepted attempts |
| Accepted share | Accepted attempts | All attempts, abandoned and rejected included |
| Active minutes per accepted result | All recorded active minutes, failed attempts included. Unknown when none was recorded. A lower bound, stated in a caveat, while some attempts have no complete time record. | Accepted attempts |
| Median elapsed time | Median of `elapsedMinutes` of accepted attempts | Accepted attempts with elapsed time recorded |
| Quality-failure rate | Accepted results with a quality failure | Accepted results that were checked |
| Rework rate | Accepted results that were reworked | Accepted results with rework recorded |

**Component summaries.** Where a team recorded only one median per step and kept no
per-task rows (`basis: "component_summary"`), the dashboard shows the figure as "Sum of
component medians (not an observed median of task totals)". It reports no median total, no
accepted share and no verdict for that measurement, and the customer objective that depends
on it stays unknown.

**Spread behind a median.** Beside each median the dashboard and the downloaded customer
review state n, the number of values behind it, and the 75th percentile. For the median active
time per accepted result they add the 25th percentile and the range.

| Rule | Definition |
| --- | --- |
| Percentile method | Linear interpolation at position (n − 1) × p of the sorted values, counted from 0. At p = 0.5 it equals the median. Other methods give other quartiles for a small sample. |
| Values used | The same as for the median beside it: accepted attempts that record the figure |
| Smallest sample | Percentiles from 10 values, the range from two. n is always shown. |
| Component summary | Unknown. The sample size alone was recorded. |
| Rounding | One decimal, on display only |

The spread does not enter the verdict, and no significance test is run. A wide or overlapping
spread is a reason to read the change of the medians with care.

**Productivity and quality are assessed separately.**

| Assessment | Improved or not worse when | Otherwise |
| --- | --- | --- |
| Productivity | Median active time fell by at least 10% and the accepted share did not fall | Not improved |
| Quality | Neither the quality-failure rate nor the rework rate rose | Worse |
| Value verdict | Both of the above hold | Not demonstrated |

The verdict is unknown when a phase has fewer than 10 timed, accepted results, when quality
failures were not captured, when a phase is a component summary, or when there is no
follow-up. Waiting time never enters the verdict.

**Missingness is reported, not imputed.** An accepted result without a complete time record
is left out of the median and counted in a caveat. A duplicated task record (same id) is
counted once and reported. Elapsed time recorded for only part of the sample is stated as
"n of m recorded".

**Attribution.** A before-and-after comparison without a comparison group shows a
difference, not a cause. Concurrent changes are listed next to every result.

**Financial illustration.** Calculated only for a demonstrated verdict with recorded cost
and volume assumptions: saved minutes ÷ 60 × yearly results × hourly cost. It is labelled
an illustration and prints its formula and assumptions.

### Cost per outcome and time saved (`lib/engagement/value-metrics.ts`, `/value`)

An outcome is an accepted result. Both measures come from the attempts above; nothing new is
recorded for them.

| Measure | Definition | Unknown when |
| --- | --- | --- |
| Cost per outcome | Active minutes per accepted result ÷ 60 × the cost rate the reader enters, to the cent. Failed attempts are included, as in the measure it starts from, which is rounded to whole minutes. | No cost rate is given, the phase was not measured or is a component summary, no result was accepted, or no active minutes are recorded |
| Change in cost per outcome | Follow-up minus baseline | Either cost is Unknown or a lower bound |
| Time saved per accepted result | Baseline minus follow-up of the median active time per accepted result, the change the verdict reads. Shown as "less" or "more", with the verdict beside it. | Either median is Unknown |
| Time saved stated by events | Sum of `timeSavedMs` per app, with "n of m events" that state it. A claim of the source app without a baseline, so it is not added to the measured figures. | No event of the app states a value |

- **Two bases.** Cost spreads the effort on every attempt over the accepted results. Time saved
  compares medians of accepted results. The two can move apart, and one is not the other
  multiplied by the rate.
- **Lower bound.** While some attempts have no complete time record, the cost reads "at least".
- **The cost rate.** The reader enters it on the page (`?costPerHour=`, 0 to 10,000, at most two
  decimals). None is suggested, stored or taken from the financial illustration. A rate that
  cannot be read is ignored and reported. It should be a blended planning rate, never one
  person's pay, because it is part of the page's address.
- **Active time only.** Licence fees and other costs are not recorded, so the full cost of an
  outcome is Unknown.
- **As-of date.** Each phase states its own window on the account page. The as-of date does not
  change these figures.

### Correction of earlier figures

Before 6 October 2026 the dashboard added the three component medians and reported the sum
as the median time to an acceptable result. On the two scenario fixtures:

| Scenario | Reported before | Corrected median of task totals |
| --- | --- | --- |
| A, before the intervention | 150 min | 167.5 min (10 accepted of 12 attempts) |
| A, after | 80 min | 90 min (30 of 31) |
| B, before the refresher training | 210 min | 222.5 min (24 of 27) |
| B, after | 245 min | 260 min (26 of 32) |

The component medians are unchanged (25/70/55, 20/45/15, 35/90/85, 30/105/110). The
direction of both scenarios is unchanged; the financial illustration for scenario A moved
from about EUR 42,100 to about EUR 46,600 a year. All figures are synthetic.

## 4. Practitioner task measures (`lib/evidence/schema.ts`, research pack)

One record per participant per observed task.

| Field | Definition |
| --- | --- |
| `completion` | `completed_unaided`, `completed_with_assistance`, `not_completed`: whether a final decision was stated within the task time |
| `assistanceCount` | Moderator prompts that gave direction |
| `interpretationErrors` | Times the participant misread what the output or a status means |
| `trustConcerns` | Distinct stated or shown concerns about relying on the output |
| `acceptable` | The result meets the task's answer key |
| `minutesToAcceptable` | Active minutes to an acceptable result; empty if none was reached |

`completion` and `acceptable` are independent. A confident wrong sign-off is
`completed_unaided` and not acceptable.

Evidence types, strongest first: `observed_task`, `past_behaviour`, `opinion_on_proposal`.
A priority cannot rest on opinions about a proposal alone.

A follow-up comparison sets baseline and follow-up measures side by side as counts. With
four to eight sessions per round no percentage is reported. Every comparison lists
returning participants (learning effect), new participants, document differences and the
number of sessions.

## 5. Change status (`data/evidence-loop.json`)

| Field | Values | Rule |
| --- | --- | --- |
| Decision | `prioritised`, `needs_evidence`, `deferred`, `rejected` | Carries confidence (`low`, `medium`, `high`), rationale, date and role. Confidence is a recorded judgment. |
| Delivery | `not_started`, `in_progress`, `released`, `deferred`, `rejected` | `released` requires release evidence. Delivery requires a prior decision to prioritise and acceptance criteria recorded before implementation started. Rank never sets it. |
| Outcome | `supported`, `contradicted`, `inconclusive`; derived `awaiting_evidence`, `not_applicable` | Requires a release and a follow-up observation held after it. `supported` and `contradicted` require task measures on both sides. A release without an assessed follow-up is `awaiting_evidence`. |

The routing status of a feedback item (`new`, `triaged`, `shared_with_product`) describes
triage inside the vendor. It is not a delivery status and is not evidence of customer value.

## 6. Feedback priority score (`product-feedback-loop`, formula v2)

| Term | Definition |
| --- | --- |
| Severity weight | blocker 4, high 3, medium 2, low 1 |
| Reach | Distinct accounts that raised the theme |
| Account signal | ARR-band weight (0 to 4) × renewal-risk weight (1.0 to 1.5). Unknown when the band is not recorded. |
| Commercial factor | 1 + mean known account signal ÷ 6. Between 1 and 2. |
| Score | Severity weight × reach × commercial factor |

Reach enters once. An account with no contract value has signal 0 and still counts towards
reach. An account without a recorded band is left out of the mean and named in the output.

Themes classed `quality_control` form a separate lane that is listed first and ordered by
severity, then reach. Commercial size does not order that lane.

All weights are judgments. `WEIGHTS["reviewed_on"]` is empty until a named person has
reviewed them, and every output prints that state.

## 7. Health score and expansion

The health score (`lib/health.ts`) summarises licence use, trend and reviewed output.
Expansion readiness (`lib/engagement/expansion.ts`) is decided from six evidence criteria and
never from the health score. Product-change evidence is shown in the customer review and is
not a seventh criterion.

### Formula versions

`HEALTH_FORMULA_VERSION` names the weights and penalties in `data/health-config.json`, the
band floors and the arithmetic of `computeHealth`. The version is printed with the score on
`/` and the account pages, in "How this score is built" and in the portfolio CSV. Scores are
comparable only within one version. `lib/health-version.test.ts` fails when a weight, a
penalty, a band floor or the arithmetic changes without a new version and a new row here.

| Version | Since | Weights | Penalty per high / medium / low blocker | Lowest score for needs attention / steady / healthy | Change |
| --- | --- | --- | --- | --- | --- |
| 1 (no identifier was printed) | 2026-07-03 | licence use 0.50, trend 0.30, feedback routed to Product 0.20 | 12 / 6 / 2, at most 40 | 40 / 60 / 80 | First published formula |
| `legal-ai-adoption.health-score.v2` | 2026-10-07 | licence use 0.45, trend 0.25, reviewed output 0.30 | 12 / 6 / 2, at most 40 | 40 / 60 / 80 | Feedback routed to Product is no longer an input. Reviewed output (verified drafts divided by drafts) replaces it. When it was not captured it is left out and the other weights are rescaled to 100. |

The stored score of the last QBR carries no version. The bundled fixtures state it under the
current formula ([data/README.md](../data/README.md)). In any other data a change since the
last QBR may come from the account or from the formula.

An account that a viewer creates in the tracker has no score from an earlier QBR. The page
then says "Last QBR score Unknown" and shows no change.

**Zero seats.** For an account without seats the formula counts licence use as 0 and keeps the
full weight. Everywhere else a rate with a zero denominator reads Unknown. The exception is
part of version 2 and stays until a later version changes it.
