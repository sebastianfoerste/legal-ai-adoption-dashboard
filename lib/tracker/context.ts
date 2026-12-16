import { AsyncLocalStorage } from "node:async_hooks";
import type { Account, Blocker, FeedbackItem } from "../schema";

/** The records a request is reading. Absent outside a signed-in render, which keeps the JSON fixtures. */
export interface TrackerRecords {
  accounts: Account[];
  blockers: Blocker[];
  feedback: FeedbackItem[];
}

const storage = new AsyncLocalStorage<TrackerRecords>();

export function currentRecords(): TrackerRecords | undefined {
  return storage.getStore();
}

export function runWithRecords<T>(records: TrackerRecords, fn: () => T): T {
  return storage.run(records, fn);
}
