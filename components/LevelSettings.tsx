/** Admin-only editor. The API enforces access and repeats validation. */
"use client";
import { useEffect, useState } from "react";
import { fields, validRules } from "@/lib/aw/level-rules";
export function LevelSettings() {
  const [rules, set] = useState<Record<string, number> | null>(null),
    [status, message] = useState(""),
    [busy, saving] = useState(false);
  const url = "/api/cloudflare/admin?action=levels";
  useEffect(() => {
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw Error();
        set((await r.json()) as Record<string, number>);
      })
      .catch(() => message("Nastavení se nepodařilo načíst."));
  }, []);
  return (
    <form
      className="mb-6 space-y-4 rounded-2xl border bg-white p-5"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!rules || !validRules(rules) || busy) return;
        saving(true);
        try {
          const r = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ resource: "levels", rules }),
          });
          if (!r.ok) throw Error();
          message("Uloženo. Běžící odpočty zůstávají stejné.");
        } catch {
          message("Změny se nepodařilo uložit.");
        } finally {
          saving(false);
        }
      }}
    >
      <h2 className="font-bold">Úrovně a titul AgeWinner</h2>
      <p className="text-sm">
        Změna se projeví při dalším vyhodnocení profilů. Rozdíly v procentech
        zadej jako kladnou velikost.
      </p>
      {rules && (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(fields).map(([k, [label, min, max, step]]) => (
              <label key={k} className="text-sm">
                {label}
                <input
                  required
                  className="block w-full rounded-lg border border-slate-400 p-2"
                  min={min}
                  max={max}
                  step={step ?? 1}
                  type="number"
                  value={Number.isFinite(rules[k]) ? rules[k] : ""}
                  onChange={(e) => {
                    set({ ...rules, [k]: e.target.valueAsNumber });
                    message("");
                  }}
                />
              </label>
            ))}
          </div>
          {!validRules(rules) && (
            <p role="alert">
              Zkontroluj pořadí hranic a čekacích dob, hodnoty a počet
              tipujících.
            </p>
          )}
          <button
            disabled={busy || !validRules(rules)}
            className="rounded-lg bg-emerald-800 px-4 py-2 text-white disabled:opacity-50"
          >
            Uložit pravidla
          </button>
        </>
      )}
      <p role="status">{status}</p>
    </form>
  );
}
