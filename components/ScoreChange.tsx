import { scoreChange } from "@/lib/health-explain";

/** The change since the last QBR. Without a stored score it says so instead of a change from 0. */
export function ScoreChange({ score, previous }: { score: number; previous: number | null }) {
  const change = scoreChange(score, previous);
  const base = "inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-semibold";
  if (change === null) {
    return <span className={`${base} border-dashed border-unknown bg-white text-muted`}>Last QBR score Unknown</span>;
  }
  const { delta } = change;
  const tone =
    delta > 0
      ? "bg-emerald-50 text-emerald-700 border-emerald-100"
      : delta < 0
        ? "bg-red-50 text-red-700 border-red-100"
        : "bg-gray-50 text-gray-600 border-gray-100";
  return (
    <span className={`${base} ${tone}`}>
      {delta > 0 ? `+${delta} (QBR ↗)` : delta < 0 ? `${delta} (QBR ↘)` : "Stable (QBR)"}
    </span>
  );
}
