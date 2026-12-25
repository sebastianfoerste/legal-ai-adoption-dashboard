import type { Metadata } from "next";
import { AsOfNote } from "@/components/AsOfNote";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { SyntheticNotice } from "@/components/SyntheticNotice";
import { CostPerOutcomeTable, RecordedTimeSavedTable, TimeSavedTable } from "@/components/engagement/ValueMetricsTables";
import { getAccounts } from "@/lib/data";
import { resolveAsOf } from "@/lib/engagement/as-of";
import { getValueMeasurements } from "@/lib/engagement/data";
import { MAX_COST_PER_HOUR, readCostPerHour, valueMetrics } from "@/lib/engagement/value-metrics";
import { withViewerPortfolio } from "@/lib/tracker/page-session";
import { recordedTimeSaved } from "@/lib/workflow-governance";

export const metadata: Metadata = { title: "Value Metrics" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ValuePage(props: { searchParams?: SearchParams }) {
  return withViewerPortfolio(() => renderValue(props));
}

async function renderValue({ searchParams }: { searchParams?: SearchParams }) {
  const query = (await searchParams) ?? {};
  const asOf = resolveAsOf(query.asOf);
  const rate = readCostPerHour(query.costPerHour);
  const { rows, unmeasuredAccounts } = valueMetrics(getAccounts(), getValueMeasurements(), rate.eurPerHour);

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-6 py-10">
      <PageHeader
        title="Value Metrics"
        subtitle="What an accepted result costs in active time, and how much time was saved. A figure without its inputs reads Unknown, never 0."
      >
        <AsOfNote asOf={asOf} />
      </PageHeader>
      <SyntheticNotice />

      <Card>
        <h2 className="text-title font-semibold">Cost per outcome</h2>
        <p className="mt-1 text-sm text-gray-600">
          An outcome is a result the responsible lawyer accepted. All active minutes recorded in a phase, failed attempts
          included, are divided by its accepted results and multiplied by your cost rate.
        </p>
        <form method="GET" action="/value" className="mt-4 flex flex-wrap items-end gap-3">
          {asOf.source === "query" && <input type="hidden" name="asOf" value={asOf.date} />}
          <div>
            <label htmlFor="costPerHour" className="block text-xs font-semibold uppercase text-gray-600">
              Cost rate, EUR per hour
            </label>
            <input
              id="costPerHour"
              name="costPerHour"
              type="number"
              inputMode="decimal"
              min="0"
              max={MAX_COST_PER_HOUR}
              step="0.01"
              defaultValue={rate.eurPerHour ?? ""}
              aria-describedby="costPerHour-note"
              className="mt-1 block w-44 rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 shadow-sm focus:border-violet-500 focus:outline-none focus:ring-1 focus:ring-focus"
            />
          </div>
          <button
            type="submit"
            className="inline-flex cursor-pointer items-center rounded-lg bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-violet-700 focus:outline-none focus:ring-2 focus:ring-focus"
          >
            Apply
          </button>
        </form>
        <p id="costPerHour-note" className="mt-2 text-xs text-gray-600">
          No rate is suggested or stored. Use a blended planning rate, never one person&apos;s pay: it becomes part of this
          page&apos;s address.
        </p>
        <p className="mt-1 text-xs text-gray-600" role="status">
          {rate.eurPerHour === null
            ? "No cost rate given, so every cost is Unknown."
            : `Costs use EUR ${rate.eurPerHour} per hour, the rate you gave.`}
          {rate.ignored && (
            <span className="ml-1 text-amber-700">
              Ignored the rate in the address: not a number from 0 to {MAX_COST_PER_HOUR} with at most two decimals.
            </span>
          )}
        </p>
        <CostPerOutcomeTable rows={rows} />
        <p className="mt-3 text-xs text-gray-500">
          Active time only. Licence fees and other costs are not recorded, so the full cost of an outcome is Unknown.
        </p>
      </Card>

      <Card>
        <h2 className="text-title font-semibold">Time saved per accepted result</h2>
        <p className="mt-1 text-sm text-gray-600">
          The change in the median active time per accepted result between the two phases. Read it with the verdict, which
          also asks whether quality held. A before-and-after comparison shows a difference, not its cause.
        </p>
        <TimeSavedTable rows={rows} />
        {unmeasuredAccounts.length > 0 && (
          <p className="mt-3 text-sm text-gray-700">
            No value measurement, so cost per outcome and time saved are Unknown: {unmeasuredAccounts.join(", ")}.
          </p>
        )}
      </Card>

      <Card>
        <h2 className="text-title font-semibold">Time saved stated by workflow events</h2>
        <p className="mt-1 text-sm text-gray-600">
          What the source apps state in their synthetic events. It has no baseline and is not checked, so it is not added
          to the measured figures above.
        </p>
        <RecordedTimeSavedTable rows={recordedTimeSaved()} />
      </Card>
    </main>
  );
}
