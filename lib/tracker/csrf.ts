/** A state-changing request from this app's own page. Does not compare Origin with Host. */
export function sameOriginWrite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site !== null) return false;
  const origin = request.headers.get("origin");
  return origin !== null && origin !== "null" && origin !== "";
}

/** A path on this app. Anything else becomes the tracker, so a redirect cannot leave the site. */
export function safeReturnPath(value: string | undefined): string {
  if (!value) return "/tracker";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/tracker";
  if (value.includes("://") || value.includes("\\") || value.includes("\n") || value.includes("\r")) return "/tracker";
  if (value.length > 200) return "/tracker";
  return value;
}

export function withNotice(path: string, notice: string): string {
  const [base, query] = path.split("?");
  const params = new URLSearchParams(query ?? "");
  params.set("notice", notice);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
