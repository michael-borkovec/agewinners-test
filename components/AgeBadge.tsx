/** Community mark A. The W follows the two strokes of public/aw-v4.svg. */
import { badgePaths, badgeColors, badgeTitles } from "@/lib/social/social-mark";
export type Community = {
  tier: number;
  winner: boolean;
  months?: number | null;
  periods?: Array<{ started: number; ended: number | null }>;
};
export function AgeBadge({ value }: { value?: Community | null }) {
  if (!value) return null;
  const i = value.winner ? 3 : value.tier,
    color = badgeColors[i];
  return (
    <span className="inline-flex shrink-0 flex-col items-center justify-center gap-1 align-middle text-xs font-bold leading-tight text-slate-800">
      <svg viewBox="29 -2 82 66" width="38" height="31" aria-hidden="true">
        <path
          d={badgePaths[0]}
          fill="none"
          stroke="currentColor"
          strokeWidth="5.1"
          strokeLinecap="round"
        />
        <path d={badgePaths[1]} fill={i === 3 ? "#dca524" : color} />
        {i === 2 && (
          <path d={badgePaths[2]} fill="none" stroke={color} strokeWidth="4" />
        )}
        {i === 3 && <path fill="#dca524" d={badgePaths[3]} />}
      </svg>
      <span>
        Age
        <span style={{ color }}>{badgeTitles[i]}</span>
      </span>
      {value.months != null && (
        <span className="text-[11px] font-medium">
          AgeWinner · {value.months} měs.
        </span>
      )}
      {value.periods?.map((row, i) => (
        <span key={i} className="text-[11px] font-medium">
          {new Date(row.started * 1000).toLocaleDateString("cs-CZ", {
            timeZone: "UTC",
          })}{" "}
          –{" "}
          {row.ended
            ? new Date(row.ended * 1000).toLocaleDateString("cs-CZ", {
                timeZone: "UTC",
              })
            : "dosud"}
        </span>
      ))}
    </span>
  );
}
