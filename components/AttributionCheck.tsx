import type { ReactNode } from "react";
import { CountWindows } from "@/components/CountWindows";
import type { PracticeGroupUsageSummary } from "@/lib/adoption-cockpit";
import {
  MIN_ATTRIBUTED_SHARE,
  accountAttribution,
  formatAttributed,
  practiceGroupAttribution,
  type Attribution,
  type GroupStatus,
} from "@/lib/attribution";
import { isSuppressed } from "@/lib/benchmarking";
import type { Account, WorkflowUsage } from "@/lib/schema";

const cell = "px-3 py-2";

const STATUS_TEXT: Record<GroupStatus, string> = {
  consistent: "Consistent",
  above_latest_week: "Workflow users exceed the latest weekly count",
  above_seats: "Workflow users exceed the seats",
  no_workflow: "No workflow in the usage records",
  no_seats: "No seats recorded",
};

const RULE = `Not interpretable means that a workflow has more active users than its practice group has seats, that fewer than ${Math.round(
  MIN_ATTRIBUTED_SHARE * 100,
)}% of the seats are attributed, or that the seats are not recorded or do not add up. Neither threshold is calibrated against observed data.`;

function Interpretation({ attribution }: { attribution: Attribution }) {
  return attribution.interpretable ? (
    <span className="text-gray-900">Interpretable</span>
  ) : (
    <>
      <span className="inline-block rounded border border-dashed border-unknown bg-white px-1.5 py-0.5 text-xs font-semibold text-muted">
        Not interpretable
      </span>
      <span className="mt-1 block text-xs text-gray-600">{attribution.reasons.join(" ")}</span>
    </>
  );
}

const figure = (value: number | null) =>
  value === null ? <span className="italic text-unknown">Unknown</span> : value;

function Table({ caption, headers, children }: { caption: string; headers: string[]; children: ReactNode }) {
  return (
    <div tabIndex={0} className="overflow-x-auto rounded-lg border border-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-focus">
      <table className="w-full min-w-[640px] text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-gray-50 text-left text-xs uppercase tracking-wide text-muted">
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col" className="px-3 py-2 font-medium">{header}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">{children}</tbody>
      </table>
    </div>
  );
}

// How many of an account's seats the workflow usage records (data/workflows.json) speak for, and
// whether the two sources agree. Seat counts only; a group without a workflow there is not a
// group without use, and the same page may show an adoption series or a measurement for it.
export function AccountAttributionTable({ account, workflows, asOf }: { account: Account; workflows: WorkflowUsage[]; asOf: string }) {
  const { groups, groupSeats, attribution } = accountAttribution(account, workflows);
  return (
    <section aria-labelledby="attribution-title">
      <h3 id="attribution-title" className="mb-2 text-heading font-semibold text-gray-900">Attribution check</h3>
      <p className="mb-2 max-w-3xl text-sm text-gray-600">
        A seat is attributed when its practice group has at least one workflow in the usage
        records, which state runs, outputs and active users per workflow. Adoption series and time
        measurements are separate records and are not counted. A group without a workflow here
        may still be active.
      </p>
      <div className="mb-4 text-sm font-medium text-gray-900">
        {formatAttributed(attribution)} <Interpretation attribution={attribution} />
      </div>
      <Table
        caption="Workflow records compared with seats and active users, by practice group"
        headers={["Practice group", "Seats", "Active users", "Workflows", "Active users, largest workflow", "Check"]}
      >
        {groups.map((group) => (
          <tr key={group.practiceGroup}>
            <th scope="row" className={`${cell} text-left font-medium text-gray-900`}>{group.practiceGroup}</th>
            <td className={`${cell} text-gray-700`}>{figure(group.seats)}</td>
            <td className={`${cell} text-gray-700`}>{figure(group.activeUsers)}</td>
            <td className={`${cell} text-gray-700`}>{group.workflows}</td>
            <td className={`${cell} text-gray-700`}>{figure(group.workflowActiveUsers)}</td>
            <td className={`${cell} text-gray-900`}>{STATUS_TEXT[group.status]}</td>
          </tr>
        ))}
      </Table>
      <CountWindows panel="attribution" asOf={asOf} weeks={null} />
      <p className="mt-2 text-xs text-gray-600">
        The practice groups hold {groupSeats} of {account.seats} account seats. Users are not added
        across workflows, because one person may use several. {RULE}
      </p>
    </section>
  );
}

// The same share per practice group across accounts. A group with fewer active users than the
// small-cohort threshold is named without figures, as on the rest of the page. Without a
// workflow in the usage records the group's latest weekly counts decide.
export function BenchmarkAttributionTable({
  accounts,
  usage,
  workflows,
  asOf,
}: {
  accounts: Account[];
  usage: PracticeGroupUsageSummary[];
  workflows: WorkflowUsage[];
  asOf: string;
}) {
  const names = [
    ...new Set([...usage.map((row) => row.practiceGroup), ...accounts.flatMap((a) => a.practiceGroups.map((g) => g.name as string))]),
  ].sort((a, b) => a.localeCompare(b));
  const rows = names.map((practiceGroup) => {
    const measured = usage.find((row) => row.practiceGroup === practiceGroup);
    const attribution = practiceGroupAttribution(practiceGroup, accounts, workflows);
    const weekly = accounts.flatMap((a) => a.practiceGroups.filter((g) => g.name === practiceGroup).map((g) => g.activeUsers));
    const suppressed = isSuppressed(measured ?? { activeUsers: weekly.reduce((total, users) => total + users, 0) });
    return { practiceGroup, attribution, suppressed };
  });
  return (
    <section aria-labelledby="attribution-title">
      <h2 id="attribution-title" className="text-label font-semibold text-gray-900">Attribution check</h2>
      <p className="mb-4 mt-2 max-w-3xl text-sm text-gray-600">
        A seat is attributed when its practice group has at least one workflow in that account&apos;s
        usage records. Runs, active users and verified outputs below come from those records; the
        weekly trend covers all seats of the group. Active users are added across workflows, so
        a person who uses several is counted once in each. A group that is not interpretable
        gets no band and stays in the medians.
      </p>
      <Table caption="Attributed seats by practice group, across accounts" headers={["Practice group", "Attributed seats", "Comparison"]}>
        {rows.map(({ practiceGroup, attribution, suppressed }) => (
          <tr key={practiceGroup}>
            <th scope="row" className={`${cell} text-left font-medium text-gray-900`}>{practiceGroup}</th>
            {suppressed ? (
              <td colSpan={2} className={`${cell} italic text-muted`}>Suppressed: small group.</td>
            ) : (
              <>
                <td className={`${cell} text-gray-900`}>{formatAttributed(attribution)}</td>
                <td className={cell}><Interpretation attribution={attribution} /></td>
              </>
            )}
          </tr>
        ))}
      </Table>
      <CountWindows panel="benchmarkAttribution" asOf={asOf} weeks={null} />
      <p className="mt-2 text-xs text-gray-600">{RULE}</p>
    </section>
  );
}
