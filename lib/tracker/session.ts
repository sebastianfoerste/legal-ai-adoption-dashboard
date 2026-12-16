import type { Identity, VerifiedIdentity } from "../../cursor/identity";
import { getIdentity } from "../../cursor/identity";
import { runWithRecords, type TrackerRecords } from "./context";
import { readTracker, type ViewerRecords } from "./store";

export interface ViewerSession {
  signedIn: boolean;
  /** A display label only. Never the viewer id, the token, or the claims. */
  viewerLabel: string;
  simulated: boolean;
  records: ViewerRecords;
}

export function ownerKey(identity: VerifiedIdentity): string {
  // stage keeps a preview host from writing the production rows of the same person.
  return `${identity.stage}:${identity.sub}`;
}

export function viewerLabel(identity: VerifiedIdentity): string {
  if (identity.kind === "key") return identity.name ? `API key ${identity.name}` : "API key";
  return identity.name || "Signed in";
}

export function toRecords(records: ViewerRecords): TrackerRecords {
  return { accounts: records.accounts, blockers: records.blockers, feedback: records.feedback };
}

const emptyRecords = (): ViewerRecords => ({
  accounts: [],
  blockers: [],
  feedback: [],
  sampleAccountIds: [],
  sampleBlockerIds: [],
  sampleFeedbackIds: [],
});

export async function sessionFromIdentity(identity: Identity): Promise<ViewerSession> {
  if (!identity.verified) {
    return { signedIn: false, viewerLabel: "", simulated: false, records: emptyRecords() };
  }
  return {
    signedIn: true,
    viewerLabel: viewerLabel(identity),
    simulated: identity.simulated,
    records: await readTracker(ownerKey(identity)),
  };
}

export async function sessionFor(request: Request): Promise<ViewerSession> {
  return sessionFromIdentity(await getIdentity(request));
}

export async function withViewerRequest<T>(request: Request, fn: () => T | Promise<T>): Promise<T> {
  const session = await sessionFor(request);
  return runWithRecords(toRecords(session.records), fn);
}
