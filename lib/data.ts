import accountsJson from "../data/accounts.json";
import benchmarksJson from "../data/benchmarks.json";
import blockersJson from "../data/blockers.json";
import feedbackJson from "../data/feedback.json";
import workflowsJson from "../data/workflows.json";
import { assertPublicStore } from "./evidence/private-boundary";
import { currentRecords } from "./tracker/context";
import {
  accountSchema,
  benchmarkRowSchema,
  blockerSchema,
  feedbackItemSchema,
  workflowUsageSchema,
  type Account,
  type BenchmarkRow,
  type Blocker,
  type FeedbackItem,
  type WorkflowUsage,
} from "./schema";

const accounts: Account[] = accountSchema.array().parse(accountsJson);
const benchmarks: BenchmarkRow[] = benchmarkRowSchema.array().parse(benchmarksJson);
const blockers: Blocker[] = blockerSchema.array().parse(blockersJson);
// Same boundary as the evidence store: a participant record or an identifying field in a
// feedback item fails here instead of being rendered.
assertPublicStore(feedbackJson, "Feedback queue");
const feedback: FeedbackItem[] = feedbackItemSchema.array().parse(feedbackJson);
const workflows: WorkflowUsage[] = workflowUsageSchema.array().parse(workflowsJson);

// A signed-in render sets the viewer's saved records. Tests and the JSON fixtures
// are what these return when that context is absent.
export const getAccounts = (): Account[] => currentRecords()?.accounts ?? accounts;
export const getBenchmarkRows = (): BenchmarkRow[] => benchmarks;
export const getBlockers = (): Blocker[] => currentRecords()?.blockers ?? blockers;
export const getFeedback = (): FeedbackItem[] => currentRecords()?.feedback ?? feedback;
export const getWorkflowUsage = (): WorkflowUsage[] => workflows;
