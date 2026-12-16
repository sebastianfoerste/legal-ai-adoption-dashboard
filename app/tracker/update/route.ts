import { revalidatePath } from "next/cache";
import { requireIdentity } from "../../../cursor/identity";
import { safeReturnPath, sameOriginWrite, withNotice } from "../../../lib/tracker/csrf";
import { ownerKey } from "../../../lib/tracker/session";
import { applyTrackerAction } from "../../../lib/tracker/store";

export const dynamic = "force-dynamic";

export function GET() {
  return new Response("Method not allowed.", {
    status: 405,
    headers: { allow: "POST", "cache-control": "private, no-store" },
  });
}

export async function POST(request: Request) {
  if (!sameOriginWrite(request)) {
    return new Response("Cross-site request refused.", {
      status: 403,
      headers: { "cache-control": "private, no-store" },
    });
  }
  const identity = await requireIdentity(request);
  if (identity instanceof Response) return identity;
  const form = await request.formData();
  const fields: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && !(key in fields)) fields[key] = value;
  }
  const result = await applyTrackerAction(ownerKey(identity), fields);
  revalidatePath("/", "layout");
  const destination = withNotice(safeReturnPath(fields.returnTo), result.ok ? "saved" : result.error);
  return new Response(null, {
    status: 303,
    headers: { location: destination, "cache-control": "private, no-store" },
  });
}
