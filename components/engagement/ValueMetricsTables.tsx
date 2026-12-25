import type { ReactNode } from "react";
import { formatCostChange, formatEur, formatMinutesSaved, type OutcomeCost, type OutcomeValue } from "@/lib/engagement/value-metrics";
import type { PhaseSummary } from "@/lib/engagement/value";
import type { RecordedTimeSaved } from "@/lib/workflow-governance";
import { Pill } from "./Pill";
import { verdictText, verdictTone } from "./ValuePanel";

const cell = "px-3 py-2 align-top text-gray-700";

function Figure({ children }: { children: string }) {
  return children === "Unknown" ? <span className="italic text-muted">Unknown</span> : <>{children}</>;
}

function MetricsTable({ caption, columns, children }: { caption: string; columns: string[]; children: ReactNode }) {
  return (
    <>
      <p className="mt-4 text-xs text-muted md:hidden">Scroll sideways for all columns.</p>
      <div tabIndex={0} className="mt-2 overflow-x-auto focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <table className="w-full min-w-[680px] text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="px-3 py-2 font-medium">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">{children}</tbody>
        </table>
      </div>
    </>
  );
}

function WorkflowHeader({ row }: { row: OutcomeValue }) {
  const { workflowName, practiceGroup } = row.value.measurement;
  return (
    <th scope="row" className="px-3 py-2 text-left align-top font-medium text-gray-900">
      {row.accountName}
      <span className="block text-xs font-normal text-gray-500">
        {workflowName}, {practiceGroup}
      </span>
    </th>
  );
}

function NoRows({ columns }: { columns: number }) {
  return (
    <tr>
      <td colSpan={columns} className={cell}>
        No account with a value measurement.
      </td>
    </tr>
  );
}

function CostCell({ cost }: { cost: OutcomeCost }) {
  return (
    <td className={cell}>
      <Figure>{formatEur(cost.eur, cost.lowerBound)}</Figure>
      {cost.minutes !== null && (
        <span className="block text-xs text-gray-500">
          {cost.lowerBound ? "at least " : ""}
          {cost.minutes} min per accepted result
        </span>
      )}
      {cost.reason !== null && <span className="block text-xs text-gray-500">{cost.reason}</span>}
    </td>
  );
}

function MedianCell({ phase }: { phase: PhaseSummary | null }) {
  const minutes = phase?.medianActiveMinutes ?? null;
  return (
    <td className={cell}>
      <Figure>{minutes === null ? "Unknown" : `${minutes} min`}</Figure>
      {phase !== null && minutes !== null && (
        <span className="block text-xs text-gray-500">n = {phase.timedResults}</span>
      )}
    </td>
  );
}

export function CostPerOutcomeTable({ rows }: { rows: OutcomeValue[] }) {
  return (
    <MetricsTable
      caption="Cost of active time per accepted result, before and after"
      columns={["Account and workflow", "Baseline", "Follow-up", "Change"]}
    >
      {rows.map((row) => (
        <tr key={row.value.measurement.id}>
          <WorkflowHeader row={row} />
          <CostCell cost={row.cost.baseline} />
          <CostCell cost={row.cost.followUp} />
          <td className={`${cell} whitespace-nowrap font-semibold`}>
            <Figure>{formatCostChange(row.cost.changeEur)}</Figure>
          </td>
        </tr>
      ))}
      {rows.length === 0 && <NoRows columns={4} />}
    </MetricsTable>
  );
}

export function TimeSavedTable({ rows }: { rows: OutcomeValue[] }) {
  return (
    <MetricsTable
      caption="Median active time per accepted result, before and after, with the change and the verdict"
      columns={["Account and workflow", "Baseline median", "Follow-up median", "Change", "Verdict"]}
    >
      {rows.map((row) => (
        <tr key={row.value.measurement.id}>
          <WorkflowHeader row={row} />
          <MedianCell phase={row.value.baseline} />
          <MedianCell phase={row.value.followUp} />
          <td className={`${cell} whitespace-nowrap font-semibold`}>
            <Figure>{formatMinutesSaved(row.minutesSavedPerResult)}</Figure>
          </td>
          <td className={cell}>
            <Pill tone={verdictTone[row.value.verdict]}>{verdictText[row.value.verdict]}</Pill>
          </td>
        </tr>
      ))}
      {rows.length === 0 && <NoRows columns={5} />}
    </MetricsTable>
  );
}

export function RecordedTimeSavedTable({ rows }: { rows: RecordedTimeSaved[] }) {
  return (
    <MetricsTable caption="Time saved stated by events, per app" columns={["App", "Events that state it", "Time saved"]}>
      {rows.map((row) => (
        <tr key={row.appId}>
          <th scope="row" className="px-3 py-2 text-left font-medium text-gray-900">
            {row.appId}
          </th>
          <td className={cell}>
            {row.recorded} of {row.events}
          </td>
          <td className={cell}>
            <Figure>{row.minutes === null ? "Unknown" : `${row.minutes} min`}</Figure>
          </td>
        </tr>
      ))}
    </MetricsTable>
  );
}
