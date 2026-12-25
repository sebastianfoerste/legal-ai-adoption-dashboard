import { describe, expect, it } from "vitest";
import { parseWorkflowEvents, recordedTimeSaved, workflowGovernanceSnapshot } from "./workflow-governance";

describe("workflow telemetry and governance", () => {
  it("calculates reproducible collaboration metrics", () => {
    const snapshot = workflowGovernanceSnapshot();
    expect(snapshot.workflowAnalytics.events).toBe(12);
    expect(snapshot.collaborationMetrics.commentResolutionMinutes).toBe(90);
    expect(snapshot.collaborationMetrics.lockContention).toBe(1);
    expect(snapshot.workflowAnalytics.timeSavedMinutes).toBe(30);
    expect(snapshot.workflowAnalytics.byPracticeGroup["Financial Regulation"]).toBe(1);
    expect(snapshot.syntheticOnly).toBe(true);
    expect(snapshot.externalMutationAllowed).toBe(false);
  });
  it("states the recorded time saved per app with its coverage, and Unknown where no event has a value", () => {
    const rows = recordedTimeSaved();
    expect(rows.find((row) => row.appId === "micar-authorization")).toEqual({
      appId: "micar-authorization", events: 3, recorded: 1, minutes: 30,
    });
    const others = rows.filter((row) => row.appId !== "micar-authorization");
    expect(others.length).toBeGreaterThan(0);
    expect(others.every((row) => row.recorded === 0 && row.minutes === null)).toBe(true);
    expect(rows.reduce((sum, row) => sum + row.events, 0)).toBe(12);
  });
  it("flags overbroad and overlong shares", () => {
    const alerts = workflowGovernanceSnapshot().permissionGovernance.alerts;
    expect(alerts.some((alert) => alert.reason.includes("more than 20"))).toBe(true);
    expect(alerts.some((alert) => alert.reason.includes("90-day"))).toBe(true);
    expect(alerts.some((alert) => alert.reason.includes("overdue"))).toBe(true);
    expect(alerts.every((alert) => alert.href.startsWith("#event-"))).toBe(true);
  });
  it("rejects document text and client identifiers", () => {
    expect(() => parseWorkflowEvents([{ schema: "legal-workflow.event.v1", id: "bad", appId: "app", featureId: "feature", eventType: "approved", status: "approved", occurredAt: "2026-07-13T00:00:00Z", synthetic: true, documentText: "secret" }])).toThrow();
    expect(() => parseWorkflowEvents([{ schema: "legal-workflow.event.v1", id: "bad", appId: "app", featureId: "feature", eventType: "approved", status: "approved", occurredAt: "2026-07-13T00:00:00Z", synthetic: true, clientId: "client" }])).toThrow();
  });
  it("returns Unknown rates and averages, and zero counts, for an empty event set", () => {
    const snapshot = workflowGovernanceSnapshot([]);
    expect(snapshot.collaborationMetrics.reviewerCoveragePercent).toBeNull();
    expect(snapshot.collaborationMetrics.reopenRatePercent).toBeNull();
    expect(snapshot.collaborationMetrics.commentResolutionMinutes).toBeNull();
    expect(snapshot.workflowAnalytics.completionRatePercent).toBeNull();
    expect(snapshot.workflowAnalytics.timeSavedMinutes).toBeNull();
    expect(snapshot.workflowAnalytics.events).toBe(0);
    expect(snapshot.permissionGovernance.activeShares).toBe(0);
    expect(snapshot.workflowAnalytics.byProduct).toEqual({});
    expect(snapshot.workflowAnalytics.byPracticeGroup).toEqual({});
  });
});
