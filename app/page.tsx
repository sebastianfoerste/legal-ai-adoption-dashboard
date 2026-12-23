import type { Metadata } from "next";
import Link from "next/link";


// The root segment: layout.tsx's title template does not apply to the page of the same segment.
export const metadata: Metadata = { title: "Account Health · Legal AI Adoption Dashboard" };
import { getAccounts, getBlockers, getWorkflowUsage } from "@/lib/data";
import { CountWindows } from "@/components/CountWindows";
import { commonWeeks } from "@/lib/count-windows";
import { accountHealth } from "@/lib/aggregate";
import { portfolioSummary } from "@/lib/portfolio";
import { computeHealth } from "@/lib/health";
import { recommendAction } from "@/lib/actions";
import { adoptionCockpitReport, formatRate } from "@/lib/adoption-cockpit";
import { utilisation } from "@/lib/seat-use";
import { HealthBadge } from "@/components/HealthBadge";
import { ScoreChange } from "@/components/ScoreChange";
import { TrendBar } from "@/components/TrendBar";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/Card";
import { SavedViewLinks } from "@/components/SavedViewLinks";
import { listHref } from "@/lib/list-filters";
import { getSavedViews } from "@/lib/views";
import { ExportButton } from "@/components/ExportButton";
import { RecommendationPill } from "@/components/engagement/ExpansionPanel";
import { resolveAsOf } from "@/lib/engagement/as-of";
import { AsOfNote } from "@/components/AsOfNote";
import { getEngagement } from "@/lib/engagement/data";
import { accountExpansion } from "@/lib/engagement/expansion";
import { accountRenewalAid, reviewPriorityLabel } from "@/lib/engagement/renewal";
import { withViewerPortfolio } from "@/lib/tracker/page-session";

const prompts: { q: string; a: string }[] = [
  { q: "What workflow does this improve?", a: "Post-sales adoption of legal AI across a firm or in-house team." },
  { q: "Who is the user?", a: "CSMs, Legal Engineers, and Innovation leads steering an account." },
  { q: "Where does human review happen?", a: "The product gates every output behind a named lawyer; this view tracks adoption, not output." },
  { q: "What is blocked until approval?", a: "Expansion and renewal moves are surfaced as signals, never auto-actioned." },
  { q: "What would I tell Product?", a: "See the Product Feedback Queue — friction routed to product areas." },
];

function getRenewalStatus(dateStr: string, asOf: string) {
  const current = new Date(asOf);
  const renewal = new Date(dateStr);
  const diffTime = renewal.getTime() - current.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  
  const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'short', day: 'numeric' };
  const formattedDate = renewal.toLocaleDateString('en-US', options);
  
  return {
    daysLeft: diffDays,
    formattedDate,
    isUrgent: diffDays <= 90
  };
}

export default function AccountHealthPage(props: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  return withViewerPortfolio(() => renderAccountHealth(props));
}

async function renderAccountHealth({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const asOfState = resolveAsOf(params.asOf);
  const asOf = asOfState.date;
  const search = params.search ?? "";
  const type = params.type ?? "";
  const band = params.band ?? "";

  const accounts = getAccounts();
  const blockers = getBlockers();
  const summary = portfolioSummary();
  const adoptionCockpit = adoptionCockpitReport();
  const workflowWeeks = commonWeeks(getWorkflowUsage().map((w) => w.weeklyRuns));

  const stats: { label: string; value: number; tone: string }[] = [
    { label: "Accounts", value: summary.total, tone: "text-gray-900" },
    { label: "At risk", value: summary.byBand.at_risk, tone: "text-red-700" },
    { label: "Needs attention", value: summary.byBand.needs_attention, tone: "text-amber-700" },
    { label: "Steady", value: summary.byBand.steady, tone: "text-sky-700" },
    { label: "Healthy", value: summary.byBand.healthy, tone: "text-emerald-700" },
    { label: "Expansion evidence met", value: summary.byRecommendation.expand, tone: "text-violet-700" },
    { label: "Open high-sev blockers", value: summary.openHighSeverityBlockers, tone: "text-red-700" },
  ];

  // Filter accounts
  const filteredAccounts = accounts.filter((a) => {
    const health = accountHealth(a.id);
    if (type && a.type !== type) return false;
    if (band && health.band !== band) return false;
    if (search && !a.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  // Map health & renewal urgency to sort order
  const processedAccounts = filteredAccounts.map((account) => {
    const health = accountHealth(account.id);
    const renewalStatus = getRenewalStatus(account.renewalDate, asOf);
    const recorded = getEngagement(account.id);
    const expansion = recorded ? accountExpansion(account.id, asOf) : null;
    const renewal = recorded ? accountRenewalAid(account.id, asOf) : null;
    const action = recommendAction(account, blockers, health, expansion?.recommendation);

    let urgencyScore = 0;
    if (renewalStatus.daysLeft <= 90 && (health.band === "at_risk" || health.band === "needs_attention")) {
      urgencyScore = 3;
    } else if (renewalStatus.daysLeft <= 90 || health.band === "at_risk") {
      urgencyScore = 2;
    } else if (health.band === "needs_attention") {
      urgencyScore = 1;
    }

    return { account, health, renewalStatus, action, urgencyScore, expansion, renewal };
  }).sort((a, b) => {
    if (b.urgencyScore !== a.urgencyScore) {
      return b.urgencyScore - a.urgencyScore;
    }
    return a.renewalStatus.daysLeft - b.renewalStatus.daysLeft;
  });

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader
        title="Account Health"
        subtitle="Adoption, utilization, and expansion readiness across the legal-AI account portfolio. All data is synthetic."
      >
        <AsOfNote asOf={asOfState} />
        <dl className="mt-6 grid gap-3 rounded-lg border border-gray-200 bg-gray-50 p-4 text-sm sm:grid-cols-2">
          {prompts.map((p) => (
            <div key={p.q}>
              <dt className="font-medium text-gray-900">{p.q}</dt>
              <dd className="text-gray-600">{p.a}</dd>
            </div>
          ))}
        </dl>
      </PageHeader>

      <p className="mb-6 text-sm text-gray-600">
        Sample accounts are labelled Account A onward.{" "}
        <Link href="/tracker" className="font-medium text-link underline">
          Open the tracker
        </Link>{" "}
        to add an account, a blocker, or a feedback note. What you save stays with this sign-in.
      </p>

      {/* Filter UI Form (Pure Server-Side Action using standard HTML GET) */}
      <form method="GET" className="mb-8 grid gap-4 rounded-lg border border-gray-200 bg-gray-50 p-4 sm:grid-cols-3">
        <div>
          <label htmlFor="search" className="block text-xs font-semibold text-gray-500 uppercase">Search Account</label>
          <input
            type="text"
            id="search"
            name="search"
            defaultValue={search}
            placeholder="e.g. Account A"
            className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-focus"
          />
        </div>
        <div>
          <label htmlFor="type" className="block text-xs font-semibold text-gray-500 uppercase">Account Type</label>
          <select
            id="type"
            name="type"
            defaultValue={type}
            className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-focus"
          >
            <option value="">All Types</option>
            <option value="law_firm">Law Firm</option>
            <option value="in_house">In-house Team</option>
          </select>
        </div>
        <div className="flex items-end gap-2">
          <div className="grow">
            <label htmlFor="band" className="block text-xs font-semibold text-gray-500 uppercase">Health Band</label>
            <select
              id="band"
              name="band"
              defaultValue={band}
              className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-focus"
            >
              <option value="">All Bands</option>
              <option value="at_risk">At Risk</option>
              <option value="needs_attention">Needs Attention</option>
              <option value="steady">Steady</option>
              <option value="healthy">Healthy</option>
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="inline-flex items-center rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-violet-700 focus:outline-none focus:ring-2 focus:ring-focus cursor-pointer transition-colors"
            >
              Apply
            </button>
            {(search || type || band) && (
              <Link
                href="/"
                className="inline-flex items-center rounded-lg border border-gray-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-gray-700 shadow-sm hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-focus transition-colors"
              >
                Reset
              </Link>
            )}
          </div>
        </div>
      </form>
      <div className="-mt-6 mb-8">
        <SavedViewLinks views={getSavedViews("/")} currentHref={listHref("/", { search, type, band })} />
      </div>

      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-label font-medium text-gray-500">Portfolio Status</h2>
        <ExportButton filter={{ search, type, band }} asOf={asOfState.source === "query" ? asOf : undefined} />
      </div>

      <section
        className="mb-10 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
        aria-label="Portfolio overview"
      >
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-gray-200 p-3 text-center">
            <div className={`text-figure font-semibold ${s.tone}`}>{s.value}</div>
            <div className="mt-0.5 text-xs text-gray-500">{s.label}</div>
          </div>
        ))}
      </section>

      <section className="mb-10 rounded-lg border border-gray-200 bg-white p-5" aria-labelledby="adoption-cockpit-heading">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Adoption Cockpit</p>
            <h2 id="adoption-cockpit-heading" className="mt-1 text-title font-semibold text-gray-900">
              Legal AI adoption intelligence
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-gray-600">
              Synthetic aggregate view of usage across drafting, document review, knowledge and email surfaces. External action remains blocked by review policy.
            </p>
          </div>
          <span className="rounded border border-gray-200 bg-gray-50 px-2 py-1 font-mono text-xs text-gray-600">
            {adoptionCockpit.schema}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-6">
          <CommandMetric label="Active users" value={adoptionCockpit.activeUsers} />
          <CommandMetric label="Workflow runs" value={adoptionCockpit.workflowRuns} />
          <CommandMetric label="Review tables" value={adoptionCockpit.reviewTables} />
          <CommandMetric label="Draft outputs" value={adoptionCockpit.draftOutputs} />
          <CommandMetric label="Verified outputs" value={adoptionCockpit.verifiedOutputs} />
          <CommandMetric label="Blocked outputs" value={adoptionCockpit.blockedOutputs} tone="text-red-700" />
        </div>
        <CountWindows panel="cockpit" asOf={asOf} weeks={workflowWeeks} />

        <div className="mt-6 overflow-hidden rounded-lg border border-gray-100">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 bg-gray-50 px-3 py-2">
            <div>
              <h3 className="text-label font-semibold text-gray-900">Adoption controls</h3>
              <p className="mt-1 text-xs text-gray-600">{adoptionCockpit.adoptionControls.reviewNotice}</p>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded border border-gray-200 bg-white px-2 py-1 font-mono text-gray-600">
                {adoptionCockpit.adoptionControls.schema}
              </span>
              <span className="rounded border border-red-100 bg-red-50 px-2 py-1 font-semibold text-red-700">
                {adoptionCockpit.adoptionControls.externalActionAllowed ? "external allowed" : "external blocked"}
              </span>
            </div>
          </div>
          <div className="grid gap-0 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="border-b border-gray-100 p-3 lg:border-b-0 lg:border-r">
              <dl className="grid grid-cols-2 gap-3 text-xs text-gray-600">
                <div>
                  <dt className="font-semibold text-gray-900">Source mode</dt>
                  <dd>{adoptionCockpit.adoptionControls.sourceMode}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-gray-900">Deck package</dt>
                  <dd>{adoptionCockpit.adoptionControls.adoptionSignals.deckPackageReady ? "ready" : "pending"}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-gray-900">Power groups</dt>
                  <dd>{adoptionCockpit.adoptionControls.adoptionSignals.powerUserGroups}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-gray-900">Review gates</dt>
                  <dd>{adoptionCockpit.adoptionControls.adoptionSignals.reviewGatesTracked}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-gray-600">
                Sources: {adoptionCockpit.adoptionControls.generatedFrom.join(", ")}
              </p>
            </div>
            <div tabIndex={0} className="overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Surface</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Usage signal</th>
                    <th className="px-3 py-2 font-medium">Gate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {adoptionCockpit.adoptionControls.productSurfaceCoverage.map((surface) => (
                    <tr key={surface.surface}>
                      <td className="px-3 py-3 font-medium text-gray-900">{surface.surface}</td>
                      <td className="px-3 py-3">
                        <span className={`rounded border px-2 py-1 text-xs ${commandStatusClass(surface.status)}`}>
                          {surface.status.replace("_", " ")}
                        </span>
                      </td>
                      <td className="px-3 py-3 font-mono text-gray-700">{surface.usageSignal ?? "Unknown"}</td>
                      <td className="px-3 py-3 text-gray-600">{surface.reviewGate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <div tabIndex={0} className="overflow-x-auto rounded-lg border border-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            <div className="border-b border-gray-100 bg-gray-50 px-3 py-2">
              <h3 className="text-label font-semibold text-gray-900">Synthetic peer benchmarks</h3>
            </div>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Metric</th>
                  <th className="px-3 py-2 font-medium">Firm</th>
                  <th className="px-3 py-2 font-medium">Peer median</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {adoptionCockpit.benchmarks.map((benchmark) => (
                  <tr key={benchmark.metric}>
                    <td className="px-3 py-3 font-medium text-gray-900">{benchmark.metric}</td>
                    <td className="px-3 py-3 font-mono text-gray-700">{benchmark.firmValue ?? "Unknown"}</td>
                    <td className="px-3 py-3 font-mono text-gray-700">{benchmark.peerMedian}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded border px-2 py-1 text-xs ${commandStatusClass(benchmark.status)}`}>
                        {benchmark.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-gray-600">{benchmark.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <CountWindows panel="peerBenchmarks" asOf={asOf} weeks={workflowWeeks} className="border-t border-gray-100 px-3 py-2" />
          </div>

          <div tabIndex={0} className="overflow-x-auto rounded-lg border border-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
            <div className="border-b border-gray-100 bg-gray-50 px-3 py-2">
              <h3 className="text-label font-semibold text-gray-900">Release and access actions</h3>
            </div>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">Release</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Users</th>
                  <th className="px-3 py-2 font-medium">Next action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {adoptionCockpit.releaseActions.map((release) => (
                  <tr key={release.release}>
                    <td className="px-3 py-3 font-medium text-gray-900">{release.release}</td>
                    <td className="px-3 py-3">
                      <span className={`rounded border px-2 py-1 text-xs ${commandStatusClass(release.status)}`}>
                        {release.status.replace("_", " ")}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-mono text-gray-700">{release.eligibleUsers ?? "Unknown"}</td>
                    <td className="px-3 py-3 text-gray-600">{release.recommendedAction}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-gray-100 px-3 py-2 text-xs text-gray-600">
              {adoptionCockpit.releaseActions[0]?.gate}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
          {/* min-w-0: a grid item otherwise grows to its widest table and pushes the page sideways. */}
          <div className="min-w-0 space-y-5">
            <div tabIndex={0} className="overflow-x-auto rounded-lg border border-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Product</th>
                    <th className="px-3 py-2 font-medium">Runs</th>
                    <th className="px-3 py-2 font-medium">Active users</th>
                    <th className="px-3 py-2 font-medium">Review tables</th>
                    <th className="px-3 py-2 font-medium">Verified</th>
                    <th className="px-3 py-2 font-medium">Blocked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {adoptionCockpit.productUsage.map((product) => (
                    <tr key={product.product}>
                      <td className="px-3 py-3 font-medium text-gray-900">{product.product.replace("_", " ")}</td>
                      <td className="px-3 py-3 text-gray-600">{product.runs}</td>
                      <td className="px-3 py-3 text-gray-600">{product.activeUsers}</td>
                      <td className="px-3 py-3 text-gray-600">{product.reviewTables}</td>
                      <td className="px-3 py-3 text-gray-600">{product.verifiedOutputs}</td>
                      <td className="px-3 py-3 text-red-700">{product.blockedOutputs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <CountWindows panel="workflowUsage" asOf={asOf} weeks={workflowWeeks} className="border-t border-gray-100 px-3 py-2" />
            </div>

            <div tabIndex={0} className="overflow-x-auto rounded-lg border border-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
              <div className="border-b border-gray-100 bg-gray-50 px-3 py-2">
                <h3 className="text-label font-semibold text-gray-900">Practice group usage</h3>
              </div>
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2 font-medium">Practice</th>
                    <th className="px-3 py-2 font-medium">Users</th>
                    <th className="px-3 py-2 font-medium">Runs</th>
                    <th className="px-3 py-2 font-medium">Tables</th>
                    <th className="px-3 py-2 font-medium">Verified</th>
                    <th className="px-3 py-2 font-medium">Blocked</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {adoptionCockpit.practiceGroupUsage.map((group) => (
                    <tr key={group.practiceGroup}>
                      <td className="px-3 py-3 font-medium text-gray-900">{group.practiceGroup}</td>
                      <td className="px-3 py-3 text-gray-600">{group.activeUsers}</td>
                      <td className="px-3 py-3 text-gray-600">{group.workflowRuns}</td>
                      <td className="px-3 py-3 text-gray-600">{group.reviewTables}</td>
                      <td className="px-3 py-3 text-gray-600">{group.verifiedOutputs}</td>
                      <td className="px-3 py-3 text-red-700">{group.blockedOutputs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <CountWindows panel="workflowUsage" asOf={asOf} weeks={workflowWeeks} className="border-t border-gray-100 px-3 py-2" />
            </div>
          </div>

          <div className="min-w-0 rounded-lg border border-violet-100 bg-violet-50/50 p-4">
            <h3 className="text-label font-semibold text-gray-900">Ask Adoption Cockpit</h3>
            <p className="mt-2 text-sm leading-6 text-gray-700">
              {adoptionCockpit.leadershipBrief.headline}
            </p>
            <div className="mt-3 rounded-lg border border-violet-100 bg-white p-3">
              <h4 className="text-eyebrow font-bold uppercase tracking-wider text-violet-700">
                {adoptionCockpit.leadershipBrief.title}
              </h4>
              <ul className="mt-2 space-y-1 text-xs text-gray-700">
                {adoptionCockpit.leadershipBrief.slides.map((slide) => (
                  <li key={slide}>{slide}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-gray-600">{adoptionCockpit.leadershipBrief.reviewGate}</p>
            </div>
            <div className="mt-3 rounded-lg border border-violet-100 bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-eyebrow font-bold uppercase tracking-wider text-violet-700">
                    Presentation package
                  </h4>
                  <p className="mt-1 text-xs text-gray-600">{adoptionCockpit.presentationDeck.audience}</p>
                </div>
                <span className="rounded border border-gray-200 bg-gray-50 px-2 py-1 font-mono text-xs text-gray-600">
                  {adoptionCockpit.presentationDeck.schema}
                </span>
              </div>
              <dl className="mt-3 grid gap-2 text-xs text-gray-700">
                {adoptionCockpit.presentationDeck.slides.map((slide) => (
                  <div key={slide.title}>
                    <dt className="font-semibold text-gray-900">{slide.title}</dt>
                    <dd className="mt-0.5">{slide.takeaway}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-3 text-xs text-gray-600">
                Sources: {adoptionCockpit.presentationDeck.generatedFrom.join(", ")}. Formats:{" "}
                {adoptionCockpit.presentationDeck.exportFormats.join(", ")}.
              </p>
              <ul className="mt-2 space-y-1 text-xs text-gray-700">
                {adoptionCockpit.presentationDeck.evidenceList.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-gray-600">{adoptionCockpit.presentationDeck.accountOwnerReviewGate}</p>
              <p className="mt-2 text-xs text-gray-600">{adoptionCockpit.presentationDeck.exportGate}</p>
            </div>
            <div className="mt-3 rounded-lg border border-violet-100 bg-white p-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h4 className="text-eyebrow font-bold uppercase tracking-wider text-violet-700">
                    Governance panel
                  </h4>
                  <p className="mt-1 text-xs text-gray-600">{adoptionCockpit.governancePanel.schema}</p>
                </div>
                <span className="rounded border border-red-100 bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">
                  {adoptionCockpit.governancePanel.reviewGateControl.externalActionAllowed
                    ? "external allowed"
                    : "external blocked"}
                </span>
              </div>
              <dl className="mt-3 grid gap-2 text-xs text-gray-700 sm:grid-cols-2">
                <div>
                  <dt className="font-semibold text-gray-900">Audit events</dt>
                  <dd>{adoptionCockpit.governancePanel.auditTrailEntries.length}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-gray-900">Source mode</dt>
                  <dd>{adoptionCockpit.governancePanel.sourceMode}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-gray-900">Matter isolation</dt>
                  <dd>{adoptionCockpit.governancePanel.ethicalWalls.matterIsolation}</dd>
                </div>
                <div>
                  <dt className="font-semibold text-gray-900">Prompt refs</dt>
                  <dd>{adoptionCockpit.governancePanel.outputTraceability.promptRefs.length}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-gray-600">{adoptionCockpit.governancePanel.reviewGateControl.note}</p>
            </div>
            <div className="mt-4 space-y-3">
              <CommandList title="Power user groups" values={adoptionCockpit.powerUserGroups.map((group) => `${group.accountName}, ${group.practiceGroup}: ${group.runs} runs`)} />
              <CommandList title="Needs attention" values={adoptionCockpit.needsAttention} />
              <CommandList title="Recommended actions" values={adoptionCockpit.recommendedActions} />
              <CommandList title="Enabled releases" values={adoptionCockpit.releaseReadiness} />
            </div>
          </div>
        </div>

        <div tabIndex={0} className="mt-6 overflow-x-auto rounded-lg border border-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
          <div className="border-b border-gray-100 bg-gray-50 px-3 py-2">
            <h3 className="text-label font-semibold text-gray-900">Prompt improvement backlog</h3>
            <p className="mt-1 text-xs text-gray-600">
              Structured prompt contracts for workflows that need stronger source hierarchy, failure conditions or review-table output.
            </p>
          </div>
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Workflow</th>
                <th className="px-3 py-2 font-medium">Account</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Missing</th>
                <th className="px-3 py-2 font-medium">Review gate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {adoptionCockpit.promptReadiness.map((item) => (
                <tr key={`${item.accountName}-${item.workflow}`}>
                  <td className="px-3 py-3 font-medium text-gray-900">{item.workflow}</td>
                  <td className="px-3 py-3 text-gray-600">{item.accountName}</td>
                  <td className="px-3 py-3">
                    <span className={`rounded border px-2 py-1 text-xs ${commandStatusClass(item.status)}`}>
                      {item.status.replace("_", " ")}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-gray-600">
                    {item.missingFields.length ? item.missingFields.join(", ") : "Complete"}
                  </td>
                  <td className="px-3 py-3 text-gray-600">{item.reviewGate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="space-y-8">
        {processedAccounts.length === 0 ? (
          <Card>
            <p className="text-center py-6 text-sm text-gray-500">No accounts match the active search filters.</p>
          </Card>
        ) : (
          processedAccounts.map(({ account, health, renewalStatus, action, expansion, renewal }) => {
            return (
              <Card key={account.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-title font-semibold hover:text-violet-600 transition-colors">
                      <Link href={`/accounts/${account.id}`}>{account.name}</Link>
                    </h2>
                    <p className="text-sm text-gray-500">
                      {account.type === "law_firm" ? "Law firm" : "In-house team"} ·{" "}
                      {account.activeUsers}/{account.seats} seats active ({formatRate(utilisation(account.activeUsers, account.seats))})
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-gray-500">Renewal: {renewalStatus.formattedDate}</span>
                      <span className={`font-medium ${renewalStatus.daysLeft <= 90 ? "text-amber-700 font-semibold" : "text-gray-500"}`}>
                        ({renewalStatus.daysLeft > 0 ? `in ${renewalStatus.daysLeft} days` : `expired ${Math.abs(renewalStatus.daysLeft)} days ago`})
                      </span>
                      <ScoreChange score={health.score} previous={account.previousHealthScore} />
                      {renewal && renewal.reviewPriority !== "routine" && (
                        <span
                          className="inline-flex items-center rounded bg-amber-50 px-1.5 py-0.5 text-xs font-bold tracking-wider text-amber-800 uppercase"
                          title={renewal.disclaimer}
                        >
                          {reviewPriorityLabel[renewal.reviewPriority]}
                        </span>
                      )}
                    </div>
                    {expansion ? (
                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                        <RecommendationPill recommendation={expansion.recommendation} />
                        <span>
                          {expansion.counts.met} of 6 expansion criteria met, {expansion.counts.unknown} unknown
                        </span>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-gray-500">Expansion evidence is not captured for this account.</p>
                    )}
                  </div>
                  <HealthBadge health={health} breakdown={health.breakdown} />
                </div>

                <div className="mt-4 flex items-center gap-6">
                  <div>
                    <p className="text-xs uppercase tracking-wide text-muted">Weekly active users</p>
                    <TrendBar series={account.weeklyActiveUsers} />
                  </div>
                </div>

                <div className="mt-6">
                  <h3 className="text-label font-medium text-gray-900">Practice groups</h3>
                  {account.practiceGroups.length === 0 && (
                    <p className="mt-2 text-sm italic text-muted">
                      Unknown: practice groups are not captured for this account.
                    </p>
                  )}
                  <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {account.practiceGroups.map((g) => {
                      const groupHealth = computeHealth({
                        seats: g.seats,
                        activeUsers: g.activeUsers,
                        weeklyActiveUsers: g.weeklyActiveUsers,
                        openBlockers: [],
                      });
                      return (
                        <div key={g.name} className="rounded-lg border border-gray-100 bg-gray-50 p-3">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium">{g.name}</span>
                            <HealthBadge health={groupHealth} />
                          </div>
                          <p className="mt-1 text-xs text-gray-500">
                            {g.activeUsers}/{g.seats} active · {g.queriesPerWeek ?? "Unknown"} queries/wk
                          </p>
                        </div>
                      );
                    })}
                  </div>
                  <CountWindows
                    panel="accountUsage"
                    asOf={asOf}
                    weeks={commonWeeks([account.weeklyActiveUsers, ...account.practiceGroups.map((g) => g.weeklyActiveUsers)])}
                  />
                </div>

                <div className="mt-6">
                  <h3 className="text-label font-medium text-gray-900">Persona adoption</h3>
                  {account.personas.length === 0 ? (
                    <p className="mt-2 text-sm italic text-muted">
                      Unknown: persona adoption is not captured for this account.
                    </p>
                  ) : (
                    <>
                      <table className="mt-2 w-full text-sm">
                        <caption className="sr-only">Persona adoption for {account.name}</caption>
                        <thead>
                          <tr className="text-left text-xs uppercase tracking-wide text-muted">
                            <th className="py-1 font-medium">Role</th>
                            <th className="py-1 font-medium">Seats</th>
                            <th className="py-1 font-medium">Adoption</th>
                          </tr>
                        </thead>
                        <tbody>
                          {account.personas.map((p) => (
                            <tr key={p.role} className="border-t border-gray-100">
                              <td className="py-1.5">{p.role}</td>
                              <td className="py-1.5 text-gray-600">{p.count}</td>
                              <td className="py-1.5 text-gray-600">{formatRate(p.adoptionRate)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <CountWindows panel="personaAdoption" asOf={asOf} weeks={null} />
                    </>
                  )}
                </div>

                <div className="mt-6 border-t border-gray-100 pt-6">
                  <div className="rounded-lg border border-violet-100 bg-violet-50/50 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="text-eyebrow font-bold uppercase tracking-wider text-violet-600">Recommended Next Play</h3>
                        <h4 className="mt-1 text-label font-bold text-gray-900">{action.title}</h4>
                        <p className="mt-1 text-xs text-gray-600">{action.description}</p>
                      </div>
                      <div className="shrink-0">
                        <span className="inline-block rounded bg-violet-100 px-2 py-1 text-xs font-semibold text-violet-700">
                          {action.deliverable}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </main>
  );
}

function CommandMetric({
  label,
  value,
  tone = "text-gray-900",
}: {
  label: string;
  value: number;
  tone?: string;
}) {
  return (
    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 text-center">
      <div className={`text-figure font-semibold ${tone}`}>{value}</div>
      <div className="mt-0.5 text-xs text-gray-500">{label}</div>
    </div>
  );
}

function CommandList({ title, values }: { title: string; values: string[] }) {
  return (
    <div>
      <h4 className="text-eyebrow font-bold uppercase tracking-wider text-violet-700">{title}</h4>
      <ul className="mt-1 space-y-1 text-xs text-gray-700">
        {(values.length ? values : ["No items in this synthetic snapshot."]).slice(0, 4).map((value) => (
          <li key={value}>{value}</li>
        ))}
      </ul>
    </div>
  );
}

function commandStatusClass(status: string) {
  // Unknown is always grey, never a red, amber or green status.
  if (status === "unknown") {
    return "border-dashed border-unknown bg-white text-muted";
  }
  if (status === "ahead" || status === "enabled" || status === "ready") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (status === "behind" || status === "not_enabled" || status === "blocked") {
    return "border-red-200 bg-red-50 text-red-700";
  }
  return "border-amber-200 bg-amber-50 text-amber-800";
}
