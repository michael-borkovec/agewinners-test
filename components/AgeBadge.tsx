/** Community mark A. The W follows the two strokes of public/aw-v4.svg. */
export type Community = {
  tier: number;
  winner: boolean;
  months?: number | null;
  periods?: Array<{ started: number; ended: number | null }>;
};
export function AgeBadge({ value }: { value?: Community | null }) {
  if (!value) return null;
  const i = value.winner ? 3 : value.tier,
    color = ["#64748b", "#228645", "#006e35", "#996405"][i];
  return (
    <span className="inline-flex shrink-0 flex-col items-center justify-center gap-1 align-middle text-xs font-bold leading-tight text-slate-800">
      <svg viewBox="29 -2 82 66" width="38" height="31" aria-hidden="true">
        <path
          d="M33 39.5 Q41 39.6 43.6 44.1 L48.1 52.3 Q51.8 60 55.3 51.9 L62.9 35.6 Q64.5 32.1 66.3 32.1"
          fill="none"
          stroke="currentColor"
          strokeWidth="5.1"
          strokeLinecap="round"
        />
        <path
          d="M66.3 29.55 C71.5 29.55 74.4 41.4 80.4 49.5 Q81.6 51.4 82.8 49.1 C90 34.5 95.8 20 105.5 6 Q107.1 4.5 107.75 6.6 C98.1 26 94.2 39.9 86.8 54.8 C84 60.7 78.9 60.7 75.8 54.9 C70 43.8 68.5 34.65 66.3 34.65 A2.55 2.55 0 0 1 66.3 29.55 Z"
          fill={i === 3 ? "#dca524" : color}
        />
        {i === 2 && (
          <path
            d="M59 20l6 -6 6 6"
            fill="none"
            stroke={color}
            strokeWidth="4"
          />
        )}
        {i === 3 && (
          <path fill="#dca524" d="M63 1L66 10L75 13L63 25L60 16L51 13L60 10Z" />
        )}
      </svg>
      <span>
        Age
        <span style={{ color }}>
          {["Starter", "Player", "Leader", "Winner"][i]}
        </span>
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
