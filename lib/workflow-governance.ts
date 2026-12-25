import rawEvents from "../data/legal-workflow-events.json";
import {
  parseWorkflowEvents,
  WorkflowEventSchema,
  type WorkflowEvent,
} from "../packages/legal-workflow-contract/src/index";

export { parseWorkflowEvents, WorkflowEventSchema, type WorkflowEvent };

/** Total of the recorded values; null when none was recorded, so "not recorded" never reads as 0. */
const totalOf = (values: (number | undefined)[]): number | null => {
  const recorded = values.filter((value): value is number => value !== undefined);
  return recorded.length === 0 ? null : recorded.reduce((sum, value) => sum + value, 0);
};
const inMinutes = (ms: number | null): number | null => (ms === null ? null : Math.round(ms / 60000));
/** A whole percentage; null when there is nothing to divide by. */
const percentOf = (part: number, whole: number): number | null => (whole === 0 ? null : Math.round((part / whole) * 100));

/**
 * Averages, rates and totals over the events. One without a recorded value or with a zero
 * denominator is null, shown as Unknown. Counts of events, shares and alerts are 0 when there is
 * no such record, because the number of records is known.
 */
export function workflowGovernanceSnapshot(events = parseWorkflowEvents(rawEvents), now = new Date("2026-07-13T00:00:00Z")) {
  const durations = (type: string) => events.filter((event) => event.eventType === type && event.durationMs !== undefined).map((event) => event.durationMs as number);
  const averageMinutes = (values: number[]): number | null => inMinutes(values.length === 0 ? null : values.reduce((sum, value) => sum + value, 0) / values.length);
  const approvals = events.filter((event) => event.eventType === "approved").length;
  const startedRunIds = new Set(events.filter((event) => event.eventType === "workflow_started" && event.workflowRunId).map((event) => event.workflowRunId as string));
  const completedStartedRuns = new Set(events.filter((event) => event.eventType === "approved" && event.workflowRunId && startedRunIds.has(event.workflowRunId)).map((event) => event.workflowRunId as string));
  const reviewerEvents = events.filter((event) => event.reviewerRole);
  const shares = events.filter((event) => event.eventType.startsWith("share_"));
  const alerts = shares.flatMap((share) => {
    const result: Array<{ eventId: string; severity: "high" | "medium"; reason: string }> = [];
    if ((share.resourceCount ?? 0) > 20) result.push({ eventId: share.id, severity: "high", reason: "Share exposes more than 20 resources." });
    if (share.expiresAt && new Date(share.expiresAt).getTime() - now.getTime() > 90 * 86400000) result.push({ eventId: share.id, severity: "medium", reason: "Share expiry exceeds the 90-day review window." });
    if (share.status === "active" && share.expiresAt && new Date(share.expiresAt) <= now) result.push({ eventId: share.id, severity: "high", reason: "Active share is expired." });
    if (share.status === "active" && share.accessReviewDueAt && new Date(share.accessReviewDueAt) <= now) result.push({ eventId: share.id, severity: "high", reason: "Share access review is overdue." });
    if (share.guestAccess && (share.resourceCount ?? 0) > 10) result.push({ eventId: share.id, severity: "high", reason: "Guest share exposes more than 10 resources." });
    return result;
  });
  return {
    schema: "legal-ai-adoption.workflow-governance.v1" as const,
    workflowAnalytics: { events: events.length, apps: new Set(events.map((event) => event.appId)).size, workflowStarts: events.filter((event) => event.eventType === "workflow_started").length, approvals, completionRatePercent: percentOf(completedStartedRuns.size, startedRunIds.size), blockedEvents: events.filter((event) => event.status === "blocked").length, timeSavedMinutes: inMinutes(totalOf(events.map((event) => event.timeSavedMs))), versions: [...new Set(events.flatMap((event) => event.workflowVersion ? [`v${event.workflowVersion}`] : []))], byProduct: countBy(events, (event) => event.productId ?? event.appId), byPracticeGroup: countBy(events.filter((event) => event.practiceGroup), (event) => event.practiceGroup as string) },
    collaborationMetrics: { timeToFirstReviewMinutes: averageMinutes(durations("review_started")), timeToApprovalMinutes: averageMinutes(durations("approved")), commentResolutionMinutes: averageMinutes(durations("comment_resolved")), reopenRatePercent: percentOf(events.filter((event) => event.eventType === "review_reopened").length, approvals), lockContention: events.filter((event) => event.eventType === "lock_conflict").length, reviewerCoveragePercent: percentOf(reviewerEvents.length, events.length), sourceVerifications: events.filter((event) => event.eventType === "source_verified").length },
    permissionGovernance: { activeShares: shares.filter((event) => event.status === "active").length, expiredShares: shares.filter((event) => event.eventType === "share_expired").length, revokedShares: shares.filter((event) => event.eventType === "share_revoked").length, guestShares: shares.filter((event) => event.guestAccess).length, resourcesAcrossShares: shares.length === 0 ? 0 : totalOf(shares.map((event) => event.resourceCount)), overdueAccessReviews: shares.filter((event) => event.status === "active" && event.accessReviewDueAt && new Date(event.accessReviewDueAt) <= now).length, alerts: alerts.map((alert) => ({ ...alert, href: `#event-${alert.eventId}` })) },
    metricDefinitions: {
      completionRatePercent: "Approved events divided by workflow started events.",
      reviewerCoveragePercent: "Events carrying an approved reviewer role divided by all accepted events.",
      reopenRatePercent: "Review reopened events divided by approval events.",
      timeSavedMinutes: "Sum of the time saved that events record. Events without a value are left out.",
      overdueAccessReviews: "Active shares whose access-review due time is at or before the snapshot time.",
    },
    eventRecords: events.map((event) => ({ id: event.id, appId: event.appId, featureId: event.featureId, eventType: event.eventType, status: event.status, occurredAt: event.occurredAt })),
    sourceRef: "data/legal-workflow-events.json", syntheticOnly: true as const, externalMutationAllowed: false as const,
  };
}

export interface RecordedTimeSaved {
  appId: string;
  events: number;
  /** Events that state a time saved, 0 minutes included. */
  recorded: number;
  /** Total of the stated values; null when no event states one. */
  minutes: number | null;
}

/** The time saved that events state, per app, with how many events state it. By app id. */
export function recordedTimeSaved(events = parseWorkflowEvents(rawEvents)): RecordedTimeSaved[] {
  return [...new Set(events.map((event) => event.appId))].sort().map((appId) => {
    const own = events.filter((event) => event.appId === appId);
    return {
      appId,
      events: own.length,
      recorded: own.filter((event) => event.timeSavedMs !== undefined).length,
      minutes: inMinutes(totalOf(own.map((event) => event.timeSavedMs))),
    };
  });
}

function countBy(events: WorkflowEvent[], key: (event: WorkflowEvent) => string) {
  const counts = new Map<string, number>();
  for (const event of events) {
    const value = key(event);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return Object.fromEntries([...counts].sort(([left], [right]) => left.localeCompare(right)));
}
