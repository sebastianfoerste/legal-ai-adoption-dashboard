import { spreadText, type Spread } from "@/lib/engagement/value";

/** The spread and sample size under a median. Nothing without a value: the median reads Unknown. */
export function SpreadNote({ spread, detail = "short" }: { spread: Spread; detail?: "short" | "full" }) {
  if (spread.n === 0) return null;
  return (
    <span data-spread className="block text-xs font-normal text-gray-500">
      {spreadText(spread, detail).replace(/n = (\d+)/, "n\u00a0=\u00a0$1")}
    </span>
  );
}
