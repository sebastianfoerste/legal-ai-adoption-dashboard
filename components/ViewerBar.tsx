import { loadViewerSession } from "@/lib/tracker/page-session";

export async function ViewerBar() {
  const session = await loadViewerSession();
  if (!session.signedIn) {
    return <p className="px-3 text-xs text-gray-500">Sign in to open this tracker.</p>;
  }
  const prefix = session.simulated ? "Preview viewer (simulated sign-in)" : "Signed in";
  return (
    <p className="px-3 text-xs text-gray-500">
      {prefix}
      {session.viewerLabel ? `: ${session.viewerLabel}` : ""}
    </p>
  );
}
