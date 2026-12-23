import { describe, expect, it } from "vitest";
import { getAccounts, getBlockers, getFeedback } from "../data";
import { sql } from "../db";
import { portfolioSummary } from "../portfolio";
import { sameOriginWrite, safeReturnPath } from "./csrf";
import { runWithRecords } from "./context";
import { withUsage } from "./edit";
import { applyTrackerAction, readTracker } from "./store";

const headers = (init: Record<string, string>) => new Request("http://127.0.0.1/tracker/update", { headers: init });

describe("tracker persistence", () => {
  it("leaves the JSON fixtures in place when no viewer is loaded", () => {
    expect(getAccounts().some((account) => account.name === "Meridian & Cole LLP")).toBe(true);
  });

  it("seeds labelled sample accounts and keeps them out of another viewer's rows", async () => {
    const seeded = await readTracker("production:user:seed-check");
    expect(seeded.accounts.map((account) => account.name)).toEqual([
      "Account A",
      "Account B",
      "Account C",
      "Account D",
      "Account E",
    ]);
    expect(JSON.stringify(seeded)).not.toMatch(/Meridian|Brightmoor|Hanseatic|salary/i);
    expect(seeded.sampleAccountIds).toEqual(seeded.accounts.map((account) => account.id));
  });

  it("keeps an edit after a later read, and only for that sign-in", async () => {
    const owner = "production:user:persist-a";
    const other = "production:user:persist-b";
    const preview = "preview:user:persist-a";
    const before = await readTracker(other);
    const original = before.accounts.find((account) => account.id === "acct-001");
    expect(original).toBeDefined();
    const saved = await applyTrackerAction(owner, {
      intent: "update-account",
      id: "acct-001",
      name: "Account A",
      type: "law_firm",
      seats: String(original!.seats),
      activeUsers: "7",
      renewalDate: original!.renewalDate,
    });
    expect(saved).toEqual({ ok: true });
    const after = await readTracker(owner);
    const edited = after.accounts.find((account) => account.id === "acct-001");
    expect(edited?.activeUsers).toBe(7);
    expect(after.sampleAccountIds).not.toContain("acct-001");
    expect((await readTracker(other)).accounts.find((account) => account.id === "acct-001")?.activeUsers).toBe(
      original!.activeUsers,
    );
    expect((await readTracker(preview)).accounts.find((account) => account.id === "acct-001")?.activeUsers).toBe(
      original!.activeUsers,
    );
  });

  it("stores a new account, blocker and feedback note for the same sign-in", async () => {
    const owner = "production:user:create";
    const created = await applyTrackerAction(owner, {
      intent: "create-account",
      name: "Account F",
      type: "in_house",
      seats: "12",
      activeUsers: "3",
      renewalDate: "2027-06-01",
    });
    expect(created).toEqual({ ok: true });
    const records = await readTracker(owner);
    const account = records.accounts.find((item) => item.name === "Account F");
    expect(account?.activeUsers).toBe(3);
    expect(records.sampleAccountIds).not.toContain(account?.id);
    // The form asks for totals only. What it does not ask for is not captured, never 0.
    expect(account?.previousHealthScore).toBeNull();
    expect(account?.practiceGroups).toEqual([]);
    expect(account?.personas).toEqual([]);

    const blocker = await applyTrackerAction(owner, {
      intent: "create-blocker",
      accountId: account!.id,
      category: "training_gap",
      severity: "high",
      status: "open",
      affectedGroup: "Corporate",
      reEngagementAction: "Schedule a hands-on session for the Corporate group.",
      workshopFollowUp: "Compare weekly active users after the session.",
    });
    expect(blocker).toEqual({ ok: true });
    const withBlocker = await readTracker(owner);
    const savedBlocker = withBlocker.blockers.find((item) => item.accountId === account!.id && item.severity === "high");
    expect(savedBlocker).toBeDefined();
    const status = await applyTrackerAction(owner, {
      intent: "update-blocker",
      id: savedBlocker!.id,
      status: "resolved",
    });
    expect(status).toEqual({ ok: true });
    expect((await readTracker(owner)).blockers.find((item) => item.id === savedBlocker!.id)?.status).toBe("resolved");

    const feedback = await applyTrackerAction(owner, {
      intent: "create-feedback",
      accountId: account!.id,
      sourcePersona: "Associate",
      theme: "Citation check",
      productArea: "review",
      severity: "medium",
      status: "new",
      text: "Cited quotes need a source line the reviewer can open.",
    });
    expect(feedback).toEqual({ ok: true });
    const note = (await readTracker(owner)).feedback.find((item) => item.accountId === account!.id && item.theme === "Citation check");
    expect(note?.origin.kind).toBe("approved_aggregate");
    expect(note?.origin.kind).not.toBe("participant_session");
  });

  it("reads the placeholders of an account created earlier as not captured, and keeps an edit", async () => {
    const owner = "production:user:placeholders";
    await readTracker(owner);
    const id = "acct-7d0f2f4e-52c1-4d0b-9a53-1f4c0a9e6b21";
    const body = {
      id,
      name: "Account P",
      type: "law_firm",
      seats: 12,
      activeUsers: 3,
      weeklyActiveUsers: [3, 3],
      practiceGroups: [{ name: "Corporate", seats: 12, activeUsers: 3, weeklyActiveUsers: [3, 3], queriesPerWeek: 0 }],
      personas: [{ role: "Associate", count: 12, adoptionRate: 0.25 }],
      renewalDate: "2027-06-01",
      previousHealthScore: 0,
    };
    await sql("insert into tracker_accounts (owner_sub, id, body, sample) values ($1, $2, $3::jsonb, false)", [
      owner,
      id,
      JSON.stringify(body),
    ]);
    const stored = (await readTracker(owner)).accounts.find((account) => account.id === id);
    expect(stored).toMatchObject({ activeUsers: 3, previousHealthScore: null, practiceGroups: [], personas: [] });

    const saved = await applyTrackerAction(owner, {
      intent: "update-account", id, name: "Account P", type: "law_firm", seats: "12", activeUsers: "0", renewalDate: "2027-06-01",
    });
    expect(saved).toEqual({ ok: true });
    const edited = (await readTracker(owner)).accounts.find((account) => account.id === id);
    expect(edited).toMatchObject({ activeUsers: 0, previousHealthScore: null, practiceGroups: [] });
    // A sample account states its own figures and is untouched.
    const sample = (await readTracker(owner)).accounts.find((account) => account.id === "acct-001");
    expect(sample?.previousHealthScore).toBe(76);
    expect(sample?.practiceGroups).toHaveLength(3);
    expect(sample?.personas.length).toBeGreaterThan(0);
  });

  it("refuses another sign-in's record and a value the schema will not store", async () => {
    const owner = "production:user:guard-a";
    const other = "production:user:guard-b";
    await applyTrackerAction(owner, {
      intent: "create-account",
      name: "Account G",
      type: "law_firm",
      seats: "8",
      activeUsers: "2",
      renewalDate: "2027-04-01",
    });
    const id = (await readTracker(owner)).accounts.find((account) => account.name === "Account G")!.id;
    const stolen = await applyTrackerAction(other, {
      intent: "update-account",
      id,
      name: "Taken",
      type: "law_firm",
      seats: "8",
      activeUsers: "2",
      renewalDate: "2027-04-01",
    });
    expect(stolen).toEqual({ ok: false, error: "forbidden" });
    expect((await readTracker(owner)).accounts.find((account) => account.id === id)?.name).toBe("Account G");

    const invalid = await applyTrackerAction(owner, {
      intent: "update-account",
      id,
      name: "Account G",
      type: "law_firm",
      seats: "0",
      activeUsers: "2",
      renewalDate: "2026-02-31",
    });
    expect(invalid).toEqual({ ok: false, error: "invalid" });
    expect((await readTracker(owner)).accounts.find((account) => account.id === id)?.seats).toBe(8);
  });

  it("stores a label as data, including characters that would break a query built by concatenation", async () => {
    const owner = "production:user:literal";
    const name = "Account Z'); drop table tracker_accounts;--";
    expect(await applyTrackerAction(owner, {
      intent: "create-account",
      name,
      type: "law_firm",
      seats: "4",
      activeUsers: "1",
      renewalDate: "2027-03-01",
    })).toEqual({ ok: true });
    const records = await readTracker(owner);
    expect(records.accounts.some((account) => account.name === name)).toBe(true);
    expect(records.accounts.length).toBeGreaterThan(1);
  });
});

describe("tracker edits without a viewer context", () => {
  it("updates account totals without changing the fixture object or its practice groups", () => {
    const fixture = getAccounts()[0];
    const groups = fixture.practiceGroups.map((group) => ({ ...group }));
    const updated = withUsage(fixture, {
      name: "Account A",
      type: fixture.type,
      seats: 40,
      activeUsers: 4,
      renewalDate: "2027-01-15",
    });
    expect(updated.activeUsers).toBe(4);
    expect(updated.weeklyActiveUsers.at(-1)).toBe(4);
    expect(updated.practiceGroups).toEqual(groups);
    expect(fixture.activeUsers).not.toBe(4);
    expect(fixture.name).not.toBe("Account A");
  });

  it("shows an extra account that has no engagement record without throwing", async () => {
    const fixtures = getAccounts();
    const extra = { ...fixtures[0], id: "acct-extra", name: "Account Extra" };
    const seen = await runWithRecords(
      { accounts: [...fixtures, extra], blockers: getBlockers(), feedback: getFeedback() },
      async () => {
        await Promise.resolve();
        expect(getAccounts().some((account) => account.id === "acct-extra")).toBe(true);
        expect(() => portfolioSummary()).not.toThrow();
        const summary = portfolioSummary();
        const recommendations = Object.values(summary.byRecommendation).reduce((sum, count) => sum + count, 0);
        expect(recommendations).toBe(summary.total - 1);
        return getAccounts().length;
      },
    );
    expect(seen).toBe(fixtures.length + 1);
    expect(getAccounts().some((account) => account.name === "Meridian & Cole LLP")).toBe(true);
    expect(getAccounts().some((account) => account.id === "acct-extra")).toBe(false);
  });
});

describe("tracker write checks", () => {
  it("allows a same-origin write and refuses a cross-site one", () => {
    expect(sameOriginWrite(headers({ "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(sameOriginWrite(headers({ "sec-fetch-site": "none" }))).toBe(true);
    expect(sameOriginWrite(headers({ "sec-fetch-site": "cross-site" }))).toBe(false);
    expect(sameOriginWrite(headers({ origin: "http://127.0.0.1:3000" }))).toBe(true);
    expect(sameOriginWrite(headers({ origin: "null" }))).toBe(false);
    expect(sameOriginWrite(headers({}))).toBe(false);
  });

  it("keeps the redirect on this app", () => {
    expect(safeReturnPath("/tracker")).toBe("/tracker");
    expect(safeReturnPath("https://example.com")).toBe("/tracker");
    expect(safeReturnPath("//example.com")).toBe("/tracker");
  });
});
