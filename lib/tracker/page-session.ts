import { cache } from "react";
import { headers } from "next/headers";
import { getIdentity } from "../../cursor/identity";
import { runWithRecords } from "./context";
import { sessionFromIdentity, toRecords, type ViewerSession } from "./session";

export const loadViewerSession = cache(async (): Promise<ViewerSession> => {
  return sessionFromIdentity(await getIdentity(await headers()));
});

export async function withViewerPortfolio<T>(fn: () => T | Promise<T>): Promise<T> {
  const session = await loadViewerSession();
  return runWithRecords(toRecords(session.records), fn);
}
