import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AccountAttributionTable, BenchmarkAttributionTable } from "@/components/AttributionCheck";
import {
  MIN_ATTRIBUTED_SHARE,
  accountAttribution,
  formatAttributed,
  practiceGroupAttribution,
} from "./attribution";
import { UNBANDED_NOTE, buildPracticeGroupBenchmark } from "./benchmarking";
import { adoptionCockpitReport, buildPracticeGroupUsage } from "./adoption-cockpit";
import { getAccounts, getWorkflowUsage } from "./data";
import { getAdoptionSeries, getValueMeasurements } from "./engagement/data";
import type { Account, WorkflowUsage } from "./schema";
import { newAccount, withUsage } from "./tracker/edit";

const sampleAccount = getAccounts()[0];
const sampleWorkflow = getWorkflowUsage()[0];

type Group = Account["practiceGroups"][number]["name"];
const accountWith = (id: string, seats: number, groups: [Group, seats: number, activeUsers: number][]): Account => ({
  ...sampleAccount,
  id,
  seats,
  practiceGroups: groups.map(([name, groupSeats, activeUsers]) => ({
    name, seats: groupSeats, activeUsers, weeklyActiveUsers: [activeUsers, activeUsers], queriesPerWeek: null,
  })),
});
const workflowOf = (accountId: string, practiceGroup: Group, activeUsers: number, patch: Partial<WorkflowUsage> = {}): WorkflowUsage => ({
  ...sampleWorkflow, accountId, practiceGroup, activeUsers, ...patch,
});
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();

describe("one account", () => {
  it("counts the seats of the practice groups that have a recorded workflow", () => {
    const account = accountWith("a", 100, [["Corporate", 40, 30], ["Litigation", 20, 10], ["Finance", 30, 5]]);
    const check = accountAttribution(account, [
      workflowOf("a", "Corporate", 25), workflowOf("a", "Corporate", 12), workflowOf("a", "Litigation", 10), workflowOf("b", "Finance", 3),
    ]);
    expect(check.attribution).toMatchObject({ attributedSeats: 60, seats: 100, share: 0.6, interpretable: true, reasons: [] });
    expect(formatAttributed(check.attribution)).toBe("Attributed: 60 of 100 seats");
    expect(check.groups.map((g) => [g.practiceGroup, g.workflows, g.workflowActiveUsers, g.status])).toEqual([
      ["Corporate", 2, 25, "consistent"],
      ["Litigation", 1, 10, "consistent"],
      ["Finance", 0, null, "no_workflow"],
    ]);
  });

  it("never adds the users of two workflows, because one person may use both", () => {
    const account = accountWith("a", 20, [["Corporate", 20, 18]]);
    const { groups, attribution } = accountAttribution(account, [workflowOf("a", "Corporate", 15), workflowOf("a", "Corporate", 14)]);
    expect(groups[0]).toMatchObject({ workflowActiveUsers: 15, status: "consistent" });
    expect(attribution.interpretable).toBe(true);
  });

  it("is not interpretable when one workflow has more active users than the group has seats", () => {
    const account = accountWith("a", 20, [["Corporate", 18, 17]]);
    const at = (users: number) => accountAttribution(account, [workflowOf("a", "Corporate", users)]);
    expect(at(18).groups[0].status).toBe("above_latest_week");
    expect(at(18).attribution.interpretable).toBe(true);
    expect(at(19).groups[0].status).toBe("above_seats");
    expect(at(19).attribution.interpretable).toBe(false);
    expect(at(19).attribution.reasons).toEqual(["In 1 practice group a workflow has more active users than the group has seats."]);
    // The seats themselves are known, so the share is still stated.
    expect(formatAttributed(at(19).attribution)).toBe("Attributed: 18 of 20 seats");
  });

  it("marks workflow users above the latest weekly count without deciding on it", () => {
    // Workflow active users carry no window, so they may cover more than the latest week.
    const { groups, attribution } = accountAttribution(accountWith("a", 20, [["Corporate", 20, 5]]), [workflowOf("a", "Corporate", 8)]);
    expect(groups[0].status).toBe("above_latest_week");
    expect(attribution.interpretable).toBe(true);
  });

  it("is not interpretable below half of the seats, on, below and above the boundary", () => {
    const at = (covered: number) =>
      accountAttribution(accountWith("a", 100, [["Corporate", covered, 1], ["Finance", 100 - covered, 1]]), [workflowOf("a", "Corporate", 1)]).attribution;
    expect(MIN_ATTRIBUTED_SHARE).toBe(0.5);
    expect(at(49)).toMatchObject({ share: 0.49, interpretable: false });
    expect(at(49).reasons).toEqual(["Fewer than 50% of the seats are attributed."]);
    expect(at(50).interpretable).toBe(true);
    expect(at(51).interpretable).toBe(true);
  });

  it("has no share when the practice groups hold more seats than the account", () => {
    const { attribution, groupSeats } = accountAttribution(accountWith("a", 30, [["Corporate", 20, 5], ["Finance", 20, 5]]), [workflowOf("a", "Corporate", 5)]);
    expect(groupSeats).toBe(40);
    expect(attribution).toMatchObject({ attributedSeats: null, share: null, interpretable: false });
    expect(attribution.reasons).toEqual(["The practice groups hold more seats than the account."]);
    expect(formatAttributed(attribution)).toBe("Attributed: Unknown");
  });

  it("has no share without seats, and 0 seats attributed without a workflow", () => {
    const none = accountAttribution(accountWith("a", 0, []), []);
    expect(none.attribution).toMatchObject({ attributedSeats: null, seats: null, share: null, interpretable: false });
    expect(none.attribution.reasons).toEqual(["No seats are recorded."]);
    const uncovered = accountAttribution(accountWith("a", 12, [["Corporate", 12, 3]]), []);
    expect(uncovered.attribution).toMatchObject({ attributedSeats: 0, share: 0, interpretable: false });
    expect(formatAttributed(uncovered.attribution)).toBe("Attributed: 0 of 12 seats");
  });

  it("names a workflow whose practice group has no seats on record", () => {
    const { groups, attribution } = accountAttribution(accountWith("a", 20, [["Corporate", 20, 5]]), [
      workflowOf("a", "Corporate", 5), workflowOf("a", "Finance", 4),
    ]);
    expect(groups.find((g) => g.practiceGroup === "Finance")).toMatchObject({ seats: null, activeUsers: null, status: "no_seats" });
    expect(attribution).toMatchObject({ share: null, interpretable: false });
    expect(attribution.reasons).toEqual(["In 1 practice group a workflow is recorded, but no seats are."]);
  });

  it("covers nothing of an account a viewer has just created", () => {
    const account = newAccount({ id: "acct-x", name: "Account F", type: "law_firm", seats: 12, activeUsers: 3, renewalDate: "2027-06-01" });
    expect(accountAttribution(account, getWorkflowUsage()).attribution).toMatchObject({ attributedSeats: 0, seats: 12, interpretable: false });
  });

  it("does not count the seats of a created account to a practice group, because the form asks for none", () => {
    const account = newAccount({ id: "acct-x", name: "Account F", type: "law_firm", seats: 500, activeUsers: 3, renewalDate: "2027-06-01" });
    const share = (accounts: Account[]) => practiceGroupAttribution("Corporate", accounts, getWorkflowUsage());
    expect(share([...getAccounts(), account])).toEqual(share(getAccounts()));
    // Fewer seats after an edit: there is no recorded group that could hold more seats than the account.
    const edited = withUsage(account, { ...account, seats: 10 });
    expect(share([...getAccounts(), edited])).toEqual(share(getAccounts()));
    expect(formatAttributed(accountAttribution(edited, getWorkflowUsage()).attribution)).toBe("Attributed: 0 of 10 seats");
  });
});

describe("one practice group across accounts", () => {
  const accounts = [
    accountWith("a", 50, [["Corporate", 30, 20], ["Finance", 20, 5]]),
    accountWith("b", 50, [["Corporate", 20, 10]]),
    accountWith("c", 50, [["Corporate", 10, 4]]),
  ];

  it("divides by the group's seats in every account, with or without a workflow", () => {
    const result = practiceGroupAttribution("Corporate", accounts, [workflowOf("a", "Corporate", 20), workflowOf("a", "Finance", 5)]);
    expect(result).toMatchObject({ attributedSeats: 30, seats: 60, share: 0.5, interpretable: true });
  });

  it("carries an inconsistent workflow or account over to the group, as a count of accounts", () => {
    const above = practiceGroupAttribution("Corporate", accounts, [workflowOf("a", "Corporate", 31), workflowOf("b", "Corporate", 21)]);
    expect(above.reasons).toEqual(["In 2 accounts a workflow has more active users than the group has seats."]);
    const edited = [{ ...accounts[0], seats: 40 }, ...accounts.slice(1)];
    const total = practiceGroupAttribution("Corporate", edited, [workflowOf("a", "Corporate", 20)]);
    expect(total).toMatchObject({ share: null, interpretable: false });
    expect(total.reasons).toEqual(["In 1 account the practice groups hold more seats than the account."]);
    // Another account's mismatch says nothing about a group that account does not have.
    const other = practiceGroupAttribution("Corporate", [...accounts, accountWith("d", 5, [["Finance", 9, 1]])], [workflowOf("a", "Corporate", 20)]);
    expect(other.interpretable).toBe(true);
  });

  it("is unknown when the viewer has no accounts, as after signing out", () => {
    const result = practiceGroupAttribution("Corporate", [], getWorkflowUsage());
    expect(result).toMatchObject({ attributedSeats: null, seats: null, share: null, interpretable: false });
    expect(formatAttributed(result)).toBe("Attributed: Unknown");
  });
});

describe("the synthetic fixtures agree with each other", () => {
  it("no workflow has more active users than its practice group has seats or active users", () => {
    const wrong = getAccounts().flatMap((account) =>
      accountAttribution(account, getWorkflowUsage()).groups.filter((g) => g.status !== "consistent" && g.status !== "no_workflow")
        .map((g) => `${account.id} ${g.practiceGroup}: ${g.status}`),
    );
    expect(wrong).toEqual([]);
  });

  it("the practice groups of every account hold exactly the account's seats", () => {
    for (const account of getAccounts()) {
      expect(account.practiceGroups.reduce((sum, g) => sum + g.seats, 0), account.id).toBe(account.seats);
    }
  });

  it("gives the shares the pages show", () => {
    const share = (group: string) => {
      const { attributedSeats, seats, interpretable } = practiceGroupAttribution(group, getAccounts(), getWorkflowUsage());
      return [attributedSeats, seats, interpretable];
    };
    expect(share("Corporate")).toEqual([30, 76, false]);
    expect(share("Litigation")).toEqual([40, 64, true]);
    expect(share("Employment")).toEqual([8, 42, false]);
    expect(share("Finance")).toEqual([0, 22, false]);
  });
});

describe("bands", () => {
  const groups: Group[] = ["Corporate", "Litigation", "Finance", "Employment"];
  const setup = (seatsWithoutWorkflow: Partial<Record<Group, number>>) => {
    const accounts = [
      accountWith("a", 200, groups.map((name) => [name, 40, 30])),
      accountWith("b", 200, groups.filter((name) => seatsWithoutWorkflow[name]).map((name) => [name, seatsWithoutWorkflow[name]!, 5])),
    ];
    const workflows = groups.map((name, i) => workflowOf("a", name, 20 + i, { runs: 100 * (i + 1) }));
    const attribution = Object.fromEntries(groups.map((name) => [name, practiceGroupAttribution(name, accounts, workflows)]));
    return buildPracticeGroupBenchmark({ usage: buildPracticeGroupUsage(workflows), trends: [], attribution });
  };

  it("gives no band to a group that is not interpretable and leaves the medians as they are", () => {
    const all = setup({});
    const some = setup({ Employment: 90 });
    expect(all.rows.every((row) => row.band !== null)).toBe(true);
    const row = some.rows.find((r) => r.practiceGroup === "Employment")!;
    expect(row.band).toBeNull();
    expect(row.unbandedReasons).toEqual(["Fewer than 50% of the seats are attributed."]);
    expect(row.insights.join(" ")).not.toContain("median");
    expect(some.internalMedian).toEqual(all.internalMedian);
    for (const other of some.rows.filter((r) => r.practiceGroup !== "Employment")) {
      expect(other.band).toBe(all.rows.find((r) => r.practiceGroup === other.practiceGroup)!.band);
      expect(other.unbandedReasons).toEqual([]);
    }
    // An unbanded group has no place among the bands, so it stands after them.
    expect(some.rows.at(-1)!.practiceGroup).toBe("Employment");
  });

  it("blames the number of groups only when fewer than three are measured", () => {
    expect(setup({ Employment: 90 }).rows.flatMap((r) => r.unbandedReasons)).not.toContain(UNBANDED_NOTE);
    const two = buildPracticeGroupBenchmark({
      usage: buildPracticeGroupUsage([workflowOf("a", "Corporate", 20), workflowOf("a", "Litigation", 20)]),
      trends: [],
      attribution: {
        Corporate: practiceGroupAttribution("Corporate", [accountWith("a", 40, [["Corporate", 20, 20]])], [workflowOf("a", "Corporate", 20)]),
      },
    });
    expect(two.rows.find((r) => r.practiceGroup === "Corporate")!.unbandedReasons).toEqual([UNBANDED_NOTE]);
    // A group without an attribution is unknown, so it is not interpretable either.
    expect(two.rows.find((r) => r.practiceGroup === "Litigation")!.unbandedReasons).toEqual([UNBANDED_NOTE, "No seats are recorded."]);
  });

  it("states missing outputs as the reason when a share cannot be compared", () => {
    const workflows = groups.map((name) => workflowOf("a", name, 20, name === "Finance" ? { draftOutputs: 0, verifiedOutputs: 0, blockedOutputs: 0 } : {}));
    const accounts = [accountWith("a", 200, groups.map((name) => [name, 40, 30]))];
    const attribution = Object.fromEntries(groups.map((name) => [name, practiceGroupAttribution(name, accounts, workflows)]));
    const report = buildPracticeGroupBenchmark({ usage: buildPracticeGroupUsage(workflows), trends: [], attribution });
    expect(report.rows.find((r) => r.practiceGroup === "Finance")!.unbandedReasons).toEqual(["The verified share is Unknown, because no outputs are recorded."]);
  });
});

describe("tables", () => {
  const usage = adoptionCockpitReport().practiceGroupUsage;
  const benchmarkHtml = () =>
    renderToStaticMarkup(createElement(BenchmarkAttributionTable, { accounts: getAccounts(), usage, workflows: getWorkflowUsage(), asOf: "2026-07-31" }));

  it("shows every practice group on the benchmark page, with no figures for a suppressed one", () => {
    const rows = benchmarkHtml().split("<tr").slice(2).map(text);
    expect(rows).toHaveLength(4);
    const row = (group: string) => rows.find((r) => r.includes(group))!;
    expect(row("Corporate")).toContain("Attributed: 30 of 76 seats");
    expect(row("Corporate")).toContain("Not interpretable");
    expect(row("Litigation")).toContain("Attributed: 40 of 64 seats");
    expect(row("Litigation")).toContain("Interpretable");
    expect(row("Finance")).toContain("Attributed: 0 of 22 seats");
    expect(row("Employment")).toMatch(/Suppressed/);
    expect(row("Employment")).not.toMatch(/\b(5|8|42)\b/);
  });

  it("says that the active users of a group are added across its workflows", () => {
    // Corporate holds 16, 11 and 7 active users in three workflows; the card below shows the sum.
    expect(usage.find((row) => row.practiceGroup === "Corporate")?.activeUsers).toBe(34);
    expect(text(benchmarkHtml())).toContain("Active users are added across workflows, so a person who uses several is counted once in each.");
  });

  it("suppresses a group without a workflow by its active users, as the note on the page says", () => {
    const shown = (...activeUsers: number[]) =>
      text(renderToStaticMarkup(createElement(BenchmarkAttributionTable, {
        accounts: activeUsers.map((users, i) => accountWith(`a${i}`, 40, [["Finance", 40, users]])), usage: [], workflows: [], asOf: "2026-07-31",
      })));
    // 9, 10 and 11 active users: the seats alone would have shown all three.
    expect(shown(9)).toMatch(/Finance Suppressed/);
    expect(shown(9)).not.toMatch(/of 40 seats/);
    expect(shown(10)).toContain("Finance Attributed: 0 of 40 seats");
    expect(shown(6, 5)).toContain("Finance Attributed: 0 of 80 seats");
  });

  it("shows an account's groups, its total and what the groups hold", () => {
    const account = getAccounts().find((a) => a.id === "acct-001")!;
    const html = renderToStaticMarkup(createElement(AccountAttributionTable, { account, workflows: getWorkflowUsage(), asOf: "2026-07-31" }));
    const shown = text(html);
    expect(shown).toContain("Attributed: 18 of 50 seats");
    expect(shown).toContain("Not interpretable");
    expect(shown).toContain("The practice groups hold 50 of 50 account seats.");
    expect(shown).toContain("Finance 14 12 0 Unknown No workflow in the usage records");
    expect(html).toContain('scope="row"');
    expect(html).toContain('tabindex="0"');
  });

  it("does not deny a workflow that the account page shows from another record", () => {
    // The adoption series and time measurements name workflows that data/workflows.json does not hold.
    const elsewhere = getAccounts().flatMap((account) =>
      accountAttribution(account, getWorkflowUsage()).groups
        .filter((g) => g.workflows === 0)
        .filter((g) => [...getAdoptionSeries(), ...getValueMeasurements()].some((r) => r.accountId === account.id && r.practiceGroup === g.practiceGroup))
        .map((g) => ({ account, group: g.practiceGroup })),
    );
    expect(elsewhere.map(({ account, group }) => `${account.id} ${group}`)).toEqual(["acct-004 Corporate", "acct-005 Corporate"]);
    for (const { account } of elsewhere) {
      const shown = text(renderToStaticMarkup(createElement(AccountAttributionTable, { account, workflows: getWorkflowUsage(), asOf: "2026-07-31" })));
      expect(shown).toContain("No workflow in the usage records");
      expect(shown).not.toMatch(/no workflow recorded/i);
      expect(shown).toContain("Adoption series and time measurements are separate records and are not counted.");
    }
  });

  it("asks for nothing: no recommendation, no person, no ranking", () => {
    const account = getAccounts()[0];
    const all = benchmarkHtml() + renderToStaticMarkup(createElement(AccountAttributionTable, { account, workflows: getWorkflowUsage(), asOf: "2026-07-31" }));
    expect(all).not.toMatch(/you should|remove seats|rank|best|worst/i);
  });
});
