/** Counts by link variant, independent of expiring Power Score bonuses. */
import { sources, type SourceCount } from "@/lib/social/sources";
export default function SourceStats({ rows }: { rows: SourceCount[] }) {
  return (
    <section className="space-y-3 rounded-2xl bg-white p-4 text-slate-900">
      <h3 className="font-bold">Zdroje mých pozvánek</h3>
      {rows.length ? (
        <div className="overflow-auto">
          <table className="w-full text-right text-sm tabular-nums">
            <thead>
              <tr>
                {["Zdroj odkazu", "Otevření", "Registrace", "Aktivace"].map(
                  (label, i) => (
                    <th
                      key={label}
                      className={"p-2 " + (i === 0 ? "text-left" : "")}
                    >
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.source} className="border-t border-slate-100">
                  <th className="p-2 text-left font-semibold">
                    {sources[r.source]}
                  </th>
                  <td className="p-2">{r.opens}</td>
                  <td className="p-2">{r.registered}</td>
                  <td className="p-2 font-semibold text-emerald-800">
                    {r.activated}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm">
          Zatím tu nejsou žádná otevření ani registrace.
        </p>
      )}
      <p className="text-xs leading-relaxed text-slate-600">
        Zdroj označuje zvolený odkaz. Příjemce ho mohl dostat i jinak. Otevření
        registrace měříme orientačně od zavedení přehledu. Dřívější pozvánky
        jsou bez zdroje. Aktivace počítáme i po vypršení bonusu.
      </p>
    </section>
  );
}
