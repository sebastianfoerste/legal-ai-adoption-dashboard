import { z } from "zod";
import { originSchema } from "./evidence/schema";

export const severitySchema = z.enum(["low", "medium", "high"]);
export type Severity = z.infer<typeof severitySchema>;

export const personaSchema = z.object({
  role: z.enum(["Partner", "Associate", "PSL", "Innovation Lead", "In-house Counsel"]),
  count: z.number().int().nonnegative(),
  adoptionRate: z.number().min(0).max(1).describe("share of this persona active in the last 30 days"),
});
export type Persona = z.infer<typeof personaSchema>;

export const practiceGroupSchema = z.object({
  name: z.enum(["Corporate", "Finance", "Litigation", "Employment"]),
  seats: z.number().int().positive(),
  activeUsers: z.number().int().nonnegative(),
  weeklyActiveUsers: z.array(z.number().int().nonnegative()).min(2),
  /** null when not captured: shown as Unknown, never 0. */
  queriesPerWeek: z.number().int().nonnegative().nullable(),
});
export type PracticeGroup = z.infer<typeof practiceGroupSchema>;

export const accountSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["law_firm", "in_house"]),
  seats: z.number().int().positive(),
  activeUsers: z.number().int().nonnegative(),
  weeklyActiveUsers: z.array(z.number().int().nonnegative()).min(2),
  practiceGroups: z.array(practiceGroupSchema),
  personas: z.array(personaSchema),
  renewalDate: z.string(),
  /** The score at the last QBR; null when none is recorded, so no change is shown. */
  previousHealthScore: z.number().int().min(0).max(100).nullable(),
});
export type Account = z.infer<typeof accountSchema>;

export const blockerSchema = z.object({
  id: z.string(),
  accountId: z.string(),
  category: z.enum([
    "trust_in_output",
    "workflow_fit",
    "training_gap",
    "integration",
    "change_management",
    "pricing_value",
  ]),
  severity: severitySchema,
  status: z.enum(["open", "in_progress", "resolved"]),
  affectedGroups: z.array(z.string()),
  reEngagementAction: z.string(),
  workshopFollowUp: z.string(),
});
export type Blocker = z.infer<typeof blockerSchema>;

// Strict: an unknown key is refused, so a field from another record model cannot ride along.
export const feedbackItemSchema = z.strictObject({
  id: z.string(),
  // Stated on every item, as in the evidence loop. An item without it is refused, and
  // `lib/data.ts` keeps a participant record out before this schema is reached.
  origin: originSchema,
  accountId: z.string(),
  sourcePersona: personaSchema.shape.role,
  text: z.string(),
  theme: z.string(),
  productArea: z.enum(["drafting", "review", "research", "knowledge", "integrations", "admin"]),
  severity: severitySchema,
  status: z.enum(["new", "triaged", "shared_with_product"]),
});
export type FeedbackItem = z.infer<typeof feedbackItemSchema>;

export const workflowUsageSchema = z.object({
  accountId: z.string(),
  product: z.enum([
    "assistant",
    "agents",
    "knowledge",
    "review_tables",
    "word",
    "outlook",
    "shared_spaces",
  ]),
  workflow: z.string(),
  practiceGroup: practiceGroupSchema.shape.name,
  runs: z.number().int().nonnegative(),
  activeUsers: z.number().int().nonnegative(),
  reviewTables: z.number().int().nonnegative(),
  draftOutputs: z.number().int().nonnegative(),
  verifiedOutputs: z.number().int().nonnegative(),
  blockedOutputs: z.number().int().nonnegative(),
  weeklyRuns: z.array(z.number().int().nonnegative()).min(2),
  lastReleaseEnabled: z.string(),
  recommendedAction: z.string(),
});
export type WorkflowUsage = z.infer<typeof workflowUsageSchema>;

export const benchmarkRowSchema = z.object({
  metric: z.enum([
    "Active users",
    "Workflow runs",
    "Review tables",
    "Verified output rate",
    "Blocked outputs",
  ]),
  peerMedian: z.number().nonnegative(),
  higherIsBetter: z.boolean(),
  action: z.string(),
});
export type BenchmarkRow = z.infer<typeof benchmarkRowSchema>;
