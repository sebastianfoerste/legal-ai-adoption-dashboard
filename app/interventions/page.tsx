import type { Metadata } from "next";
import Link from "next/link";


export const metadata: Metadata = { title: "Interventions" };
import { getAccounts } from "@/lib/data";
import { formatDate, resolveAsOf } from "@/lib/engagement/as-of";
import { getInterventions } from "@/lib/engagement/data";
import {
  INTERVENTION_STAGES,
  interventionStage,
  stageLabel,
  summarizeInterventions,
  type InterventionStage,
} from "@/lib/engagement/interventions";
import { InterventionCard } from "@/components/engagement/InterventionCard";
import { AsOfNote } from "@/components/AsOfNote";
import { PageHeader } from "@/components/PageHeader";
import { SyntheticNotice } from "@/components/SyntheticNotice";
import { ListFilters } from "@/components/ListFilters";
import { filterFields, listHref, matchesIntervention, parseListFilter } from "@/lib/list-filters";
import { getSavedViews } from "@/lib/views";
import { withViewerPortfolio } from "@/lib/tracker/page-session";

const stageMeaning: Record<InterventionStage, string> = {
  proposed: "A problem, its evidence and a hypothesis are recorded. Nothing has started.",
  underway: "The action is being delivered. No outcome can be stated.",
  completed:
    "The action is delivered. Whether it worked is open until follow-up observations are evaluated.",
  evaluated:
    "Follow-up observations were compared with the expected result. The result can still be that it was not achieved.",
};

export default function InterventionsPage(props: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  return withViewerPortfolio(() => renderInterventions(props));
}

async function renderInterventions({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const query = (await searchParams) ?? {};
  const asOfState = resolveAsOf(query.asOf);
  const asOf = asOfState.date;
  const interventions = getInterventions();
  const summary = summarizeInterventions(interventions, asOf);
  const accounts = getAccounts();
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? id;
  const fields = filterFields("/interventions", accounts);
  const parsed = parseListFilter("/interventions", query, accounts);
  const stages = INTERVENTION_STAGES.filter((stage) => !parsed.values.stage || parsed.values.stage === stage);
  const shown = interventions.filter((i) => matchesIntervention(i, interventionStage(i), parsed.values));

  const stats: { label: string; value: number; tone: string }[] = [
    { label: "Proposed", value: summary.byStage.proposed, tone: "text-gray-900" },
    { label: "Underway", value: summary.byStage.underway, tone: "text-sky-700" },
    { label: "Completed, not evaluated", value: summary.byStage.completed, tone: "text-amber-700" },
    { label: "Evaluated", value: summary.byStage.evaluated, tone: "text-violet-700" },
    { label: "Result achieved", value: summary.byResult.achieved, tone: "text-emerald-700" },
    { label: "Result not achieved", value: summary.byResult.not_achieved, tone: "text-red-700" },
    { label: "Follow-ups overdue", value: summary.followUpsOverdue, tone: "text-red-700" },
  ];

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader
        title="Interventions"
        subtitle={`Every intervention from observed problem to evaluated outcome, as of ${formatDate(asOf)}. Delivering an action does not establish that it worked.`}
      >
        <AsOfNote asOf={asOfState} />
        <div className="mt-6">
          <SyntheticNotice />
        </div>
      </PageHeader>

      <section
        className="mb-10 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
        aria-label="Interventions by stage and result"
      >
        {stats.map((s) => (
          <div key={s.label} className="rounded-lg border border-gray-200 p-3 text-center">
            <div className={`text-figure font-semibold ${s.tone}`}>{s.value}</div>
            <div className="mt-0.5 text-xs text-gray-500">{s.label}</div>
          </div>
        ))}
      </section>

      <ListFilters
        path="/interventions"
        fields={fields}
        parsed={parsed}
        views={getSavedViews("/interventions")}
        currentHref={listHref("/interventions", parsed.values)}
        asOf={asOfState.source === "query" ? asOfState.date : undefined}
        note={`Showing ${shown.length} of ${interventions.length} interventions. The totals above cover every intervention.`}
      />

      <div className="space-y-10">
        {stages.map((stage) => {
          const inStage = shown.filter((i) => interventionStage(i) === stage);
          return (
            <section key={stage} aria-labelledby={`stage-${stage}`}>
              <h2 id={`stage-${stage}`} className="text-title font-semibold text-gray-900">
                {stageLabel[stage]} <span className="font-normal text-muted">({inStage.length})</span>
              </h2>
              <p className="mt-1 text-sm text-gray-600">{stageMeaning[stage]}</p>
              <div className="mt-4 space-y-4">
                {inStage.length === 0 && (
                  <p className="text-sm italic text-muted">
                    {parsed.values.account ? "No intervention in this stage matches these filters." : "No intervention in this stage."}
                  </p>
                )}
                {inStage.map((intervention) => (
                  <div key={intervention.id}>
                    <InterventionCard
                      intervention={intervention}
                      accountName={accountName(intervention.accountId)}
                      asOf={asOf}
                    />
                    <p className="mt-1 text-right text-xs">
                      <Link
                        href={`/accounts/${intervention.accountId}`}
                        className="font-medium text-violet-600 hover:text-violet-700"
                      >
                        Open {accountName(intervention.accountId)} →
                      </Link>
                    </p>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
