import type { Metadata } from "next";
import { getAccounts, getBlockers } from "@/lib/data";


export const metadata: Metadata = { title: "Adoption Blockers" };
import { accountHealth } from "@/lib/aggregate";
import { HealthBadge } from "@/components/HealthBadge";
import { SeverityTag } from "@/components/SeverityTag";
import { PageHeader } from "@/components/PageHeader";
import { Card } from "@/components/Card";
import type { Blocker, Severity } from "@/lib/schema";
import { ListFilters } from "@/components/ListFilters";
import { resolveAsOf } from "@/lib/engagement/as-of";
import { blockerCategoryLabel, filterFields, listHref, matchesBlocker, parseListFilter } from "@/lib/list-filters";
import { getSavedViews } from "@/lib/views";
import { withViewerPortfolio } from "@/lib/tracker/page-session";

const severityWeight: Record<Severity, number> = { low: 1, medium: 2, high: 3 };

const categoryLabel = blockerCategoryLabel;

const weightOf = (blockers: Blocker[]) =>
  blockers.reduce((sum, b) => sum + severityWeight[b.severity], 0);

export default function BlockersPage(props: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  return withViewerPortfolio(() => renderBlockers(props));
}

async function renderBlockers({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = (await searchParams) ?? {};
  const asOfState = resolveAsOf(query.asOf);
  const accounts = getAccounts();
  const accountName = (id: string) => accounts.find((a) => a.id === id)?.name ?? id;
  const fields = filterFields("/blockers", accounts);
  const parsed = parseListFilter("/blockers", query, accounts);

  const open = getBlockers().filter((b) => b.status !== "resolved" && matchesBlocker(b, parsed.values));

  const byCategory = new Map<Blocker["category"], Blocker[]>();
  for (const b of open) {
    const list = byCategory.get(b.category) ?? [];
    list.push(b);
    byCategory.set(b.category, list);
  }
  const categories = [...byCategory.entries()].sort((a, b) => weightOf(b[1]) - weightOf(a[1]));

  const atRisk = accounts
    .map((a) => ({ account: a, health: accountHealth(a.id) }))
    .filter((x) => x.health.band === "at_risk" || x.health.band === "needs_attention")
    .sort((a, b) => a.health.score - b.health.score);

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <PageHeader
        title="Adoption Blockers"
        subtitle="Open blockers grouped by category, worst first, each with a re-engagement action and a workshop follow-up."
      />

      {atRisk.length > 0 && (
        <section className="mb-8 rounded-xl border border-amber-200 bg-amber-50 p-5">
          <h2 className="text-label font-semibold text-amber-900">Accounts needing attention</h2>
          <ul className="mt-3 space-y-2">
            {atRisk.map(({ account, health }) => (
              <li key={account.id} className="flex items-center justify-between text-sm">
                <span>{account.name}</span>
                <HealthBadge health={health} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <ListFilters
        path="/blockers"
        fields={fields}
        parsed={parsed}
        views={getSavedViews("/blockers")}
        currentHref={listHref("/blockers", parsed.values)}
        asOf={asOfState.source === "query" ? asOfState.date : undefined}
        note="Filters apply to the open blockers below; the accounts needing attention are always shown."
      />

      <div className="space-y-6">
        {categories.length === 0 && (
          <p className="text-sm italic text-muted">No open blocker matches these filters.</p>
        )}
        {categories.map(([category, blockers]) => (
          <Card key={category}>
            <h2 className="text-title font-semibold">{categoryLabel[category]}</h2>
            <ul className="mt-4 space-y-4">
              {blockers.map((b) => (
                <li
                  key={b.id}
                  className="border-t border-gray-100 pt-4 first:border-t-0 first:pt-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityTag severity={b.severity} />
                    <span className="text-sm font-medium">{accountName(b.accountId)}</span>
                    <span className="text-xs text-muted">{b.affectedGroups.join(", ")}</span>
                    {b.status === "in_progress" && (
                      <span className="text-xs font-medium text-sky-700">in progress</span>
                    )}
                  </div>
                  <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-muted">Re-engagement</dt>
                      <dd className="text-gray-700">{b.reEngagementAction}</dd>
                    </div>
                    <div>
                      <dt className="text-xs uppercase tracking-wide text-muted">
                        Workshop follow-up
                      </dt>
                      <dd className="text-gray-700">{b.workshopFollowUp}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </main>
  );
}
