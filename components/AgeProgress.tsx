/** Private goals, Bank iD readiness and optional title history sharing. */
"use client";
import { useEffect, useState } from "react";
import { AgeBadge } from "./AgeBadge";
const number = (n: number | null) =>
  n == null ? "—" : n.toLocaleString("cs-CZ", { maximumFractionDigits: 2 });
const date = (t: number) =>
  new Date(t * 1000).toLocaleDateString("cs-CZ", { timeZone: "UTC" });
const endpoint = "/api/cloudflare/levels";
type HistoryRow = {
  started: number;
  ended: number | null;
  label: string;
  months: number;
};
type Data = Record<
  | "verified"
  | "tier"
  | "real_age"
  | "mean_real"
  | "p_score"
  | "leader"
  | "account_days"
  | "min_account_days"
  | "tier_days"
  | "min_leader_days"
  | "photos"
  | "min_photos"
  | "tips"
  | "min_tips"
  | "people"
  | "min_people"
  | "below_since"
  | "player"
  | "grace_days"
  | "aw_age"
  | "relative"
  | "exceptional"
  | "excellent"
  | "min_tracking_days"
  | "progress"
  | "baseline"
  | "score"
  | "fresh"
  | "min_new"
  | "fresh_score"
  | "improved"
  | "min_difference"
  | "eligible"
  | "email_verified"
  | "publish_history",
  number
> & {
  baseline_day?: string;
  first_day?: string;
  route?: string;
};
type Payload = { data: Data; history: HistoryRow[]; bank: boolean };
export function AgeProgress({ compact = false }: { compact?: boolean }) {
  const [result, set] = useState<Payload | null>(null),
    [error, fail] = useState(""),
    [busy, saving] = useState(false);
  useEffect(() => {
    const c = new AbortController();
    fetch(endpoint, { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        set((await r.json()) as Payload);
      })
      .catch(() => {
        if (!c.signal.aborted) fail("Přehled úrovně se nepodařilo načíst.");
      });
    return () => c.abort();
  }, []);
  if (!result) return <p role="status">{error}</p>;
  const { data: d, history, bank } = result;
  const winner = !!(d.route && d.verified);
  const badge = <AgeBadge value={{ tier: d.tier, winner }} />;
  if (compact)
    return (
      <a
        className="inline-flex items-center gap-4 py-3 text-sm text-emerald-800"
        href="/stats?section=power-score"
      >
        {badge} Moje úroveň →
      </a>
    );
  const ageGoal = (pct: number) =>
    d.real_age == null || !d.mean_real
      ? "—"
      : number(d.real_age - (pct * d.mean_real) / 100) + " let";
  const met = (pass: unknown) => (pass ? "✓ Splněno" : "Zatím nesplněno");
  const total = history.reduce((s, x) => s + x.months, 0);
  const criteria = [
    ["Power Score", d.p_score, d.leader],
    ["Členství ve dnech", d.account_days, d.min_account_days],
    ["Dny jako AgeLeader", d.tier === 2 ? d.tier_days : 0, d.min_leader_days],
    ["Započítané fotky", d.photos, d.min_photos],
    ["Přijaté tipy", d.tips, d.min_tips],
    ["Různí tipující", d.people, d.min_people],
  ] as const;
  async function publish(checked: boolean) {
    if (!result) return;
    saving(true);
    fail("");
    try {
      const r = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ publish: checked }),
      });
      if (!r.ok) throw Error();
      set({ ...result, data: { ...result.data, publish_history: +checked } });
    } catch {
      fail("Viditelnost se nepodařilo změnit.");
    } finally {
      saving(false);
    }
  }
  return (
    <section className="space-y-4 rounded-2xl border border-emerald-100 bg-white p-5 text-sm text-slate-800">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold">
            {winner ? "Máš titul AgeWinner" : "Cesta k titulu AgeWinner"}
          </h2>
          <p>Stačí jedna cesta a splnění společných podmínek.</p>
        </div>
        {badge}
      </div>
      {!!d.below_since && (
        <p className="rounded-xl bg-amber-50 p-3">
          Pro udržení úrovně doplň Power Score na{" "}
          {d.tier === 2 ? d.leader : d.player} do{" "}
          {date(d.below_since + d.grace_days * 86400)}.
        </p>
      )}
      <p>
        Tvůj AW věk <b>{number(d.aw_age)} let</b> · Relativní rozdíl{" "}
        <b>{number(d.relative)} %</b>
      </p>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="space-y-2 rounded-xl bg-emerald-50 p-4">
          <h3 className="font-bold">Výjimečný výsledek</h3>
          <p>
            Tvůj cíl je AW věk nejvýše <b>{ageGoal(d.exceptional)}</b>.
          </p>
          <p>Působíš alespoň o {number(d.exceptional)} % mladším dojmem?</p>
          <b>{met(d.excellent)}</b>
        </div>
        <div className="space-y-2 rounded-xl bg-slate-50 p-4">
          <h3 className="font-bold">Výjimečný pokrok</h3>
          <p>
            Za {d.min_tracking_days} dní až rok sniž AW skóre o{" "}
            {number(d.progress)} procentní body. Zlepšení musí potvrdit i nové
            fotky.
          </p>
          {d.baseline != null ? (
            <>
              <p>
                Výchozí AW skóre {number(d.baseline)} % ({d.baseline_day}) ·
                aktuálně {number(d.score)} %
              </p>
              <p>
                Cílové AW skóre <b>{number(d.baseline - d.progress)} %</b>.
                Zbývá {number(Math.max(0, d.score - d.baseline + d.progress))}{" "}
                p. b.
              </p>
              <p>
                Nové fotky {d.fresh} / {d.min_new} · AW skóre{" "}
                {number(d.fresh_score)} %
              </p>
              <b>{met(d.improved)}</b>
            </>
          ) : (
            <p>
              {d.first_day
                ? "Sledujeme od " +
                  d.first_day +
                  ". Vyhodnocení nejdříve " +
                  date(
                    Date.parse(d.first_day) / 1000 +
                      d.min_tracking_days * 86400,
                  ) +
                  "."
                : "Zatím chybí dostatečně podložený výchozí výsledek."}
            </p>
          )}
        </div>
      </div>
      <h3 className="font-bold">Společné podmínky</h3>
      <p>
        AW věk nejvýše {ageGoal(d.min_difference)} (alespoň o{" "}
        {number(d.min_difference)} % méně).{" "}
        {met(d.relative != null && d.relative <= -d.min_difference + 1e-10)}
      </p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {criteria.map(([label, n, min]) => (
          <li key={label}>
            {n >= min ? "✓" : "○"} {label} · {number(n)} / {min}
          </li>
        ))}
      </ul>
      {!d.eligible && (
        <p>Titul je dostupný dospělým uživatelům mimo testovací účty.</p>
      )}
      {!d.email_verified && <p>Potvrď svůj e-mail.</p>}
      {d.verified ? (
        <p>✓ Datum narození ověřeno přes Bank iD.</p>
      ) : d.route && bank ? (
        <form method="post" action="/api/cloudflare/levels/bank">
          <button className="rounded-lg bg-emerald-800 px-4 py-2 text-white">
            Ověřit datum narození přes Bank iD
          </button>
        </form>
      ) : (
        <p>
          {bank
            ? "Po splnění podmínek ověříš datum narození přes Bank iD."
            : "Ověření přes Bank iD zatím není dostupné. Bez ověření nelze titul udělit."}
        </p>
      )}
      {typeof window !== "undefined" &&
        new URLSearchParams(location.search).get("bank") === "failed" && (
          <p role="alert">
            Ověření nebylo dokončeno. Zkus to znovu nebo kontaktuj podporu.
          </p>
        )}
      <details>
        <summary className="cursor-pointer font-bold">
          Historie AgeWinner · celých měsíců {total}
        </summary>
        {history.map((h, i) => (
          <p key={i} className="py-2">
            {date(h.started)} – {h.ended ? date(h.ended) : "dosud"} · {h.months}{" "}
            měs. ·{" "}
            {h.label === "both"
              ? "Obě cesty"
              : h.label === "progress"
                ? "Výjimečný pokrok"
                : "Výjimečný výsledek"}
          </p>
        ))}
        {!history.length ? (
          <p>Zatím nemáš žádné období s titulem.</p>
        ) : (
          <label>
            <input
              disabled={busy}
              type="checkbox"
              checked={!!d.publish_history}
              onChange={(e) => void publish(e.target.checked)}
            />{" "}
            Zobrazit na profilu období s titulem a celkový počet měsíců
          </label>
        )}
      </details>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
