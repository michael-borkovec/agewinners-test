/**
 * File: app/admin/users/[userId]/stats/page.tsx
 *
 * Purpose:
 * - Read-only admin view of one user's development/stat history.
 * - Shows current counters and AW history without impersonation.
 * - Related API: app/api/admin/users/[userId]/stats/route.ts
 */

"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";

type AdminStatsHistoryRow = {
  snapshot_date: string;
  aw_age: number | null;
  aw_score_norm_pct: number | null;
  avg_accuracy_pct: number | null;
  power_score: number | null;
};

type AdminStatsResponse = {
  user: {
    user_id: string;
    display_name: string | null;
    avatar_url: string | null;
    registration_number: number | null;
    account_status: string;
    aw_guesses_count: number;
    aw_accuracy_sum: number;
    allow_age_visible: boolean;
  };
  counts: {
    photos: number;
    posts: number;
    tips: number;
    logins: number;
  };
  latest: AdminStatsHistoryRow | null;
  history: AdminStatsHistoryRow[];
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  return new Date(`${iso}T00:00:00`).toLocaleDateString("cs-CZ");
}

function formatNumber(value: number | string | null | undefined, digits = 1) {
  const numeric = typeof value === "number" ? value : value == null ? Number.NaN : Number(value);
  if (!Number.isFinite(numeric)) return "—";
  return numeric.toLocaleString("cs-CZ", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

function StatTile(props: { label: string; value: string | number; note?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{props.label}</div>
      <div className="mt-2 text-2xl font-bold text-slate-950">{props.value}</div>
      {props.note ? <div className="mt-1 text-xs text-slate-500">{props.note}</div> : null}
    </div>
  );
}

export default function AdminUserStatsPage() {
  const params = useParams<{ userId: string }>();
  const userId = String(params?.userId ?? "");
  const [data, setData] = useState<AdminStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);

    try {
      const endpoint = isCloudflareBackend
        ? `/api/cloudflare/admin?action=user-stats&userId=${encodeURIComponent(userId)}`
        : `/api/admin/users/${encodeURIComponent(userId)}/stats`;
      const res = await fetch(endpoint, { cache: "no-store" });
      const payload = (await res.json().catch(() => ({}))) as Partial<AdminStatsResponse> & { error?: string };
      if (!res.ok) throw new Error(payload.error ?? "Vývoj se nepodařilo načíst.");
      setData(payload as AdminStatsResponse);
    } catch (err: unknown) {
      setError(errorMessage(err, "Vývoj se nepodařilo načíst."));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const title = data?.user.display_name || data?.user.user_id || "Uživatel";
  const averageAccuracy = useMemo(() => {
    const count = Number(data?.user.aw_guesses_count ?? 0);
    const sum = Number(data?.user.aw_accuracy_sum ?? 0);
    return count > 0 ? sum / count : null;
  }, [data]);

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <Link href="/admin?tab=users" className="text-sm font-semibold text-blue-950 hover:underline">
              Zpět do adminu
            </Link>
            <h1 className="mt-3 text-2xl font-bold text-slate-950">Můj vývoj</h1>
            <p className="mt-1 text-sm text-slate-600">
              Read-only pohled na vývoj uživatele <span className="font-semibold text-slate-900">{title}</span>.
            </p>
          </div>

          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            Obnovit
          </button>
        </div>

        {error ? <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div> : null}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Načítám vývoj...</div>
        ) : !data ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600">Data nejsou dostupná.</div>
        ) : (
          <div className="space-y-5">
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatTile label="Fotky" value={data.counts.photos} />
              <StatTile label="Posty" value={data.counts.posts} />
              <StatTile label="Tipy" value={data.counts.tips} note={`Průměrná přesnost ${formatNumber(averageAccuracy, 1)} %`} />
              <StatTile label="Přihlášení" value={data.counts.logins} />
              <StatTile label="AW věk" value={formatNumber(data.latest?.aw_age ?? null, 1)} />
              <StatTile label="AW skóre" value={`${formatNumber(data.latest?.aw_score_norm_pct ?? null, 1)} %`} />
              <StatTile label="Přesnost" value={`${formatNumber(data.latest?.avg_accuracy_pct ?? averageAccuracy, 1)} %`} />
              <StatTile label="Power skóre" value={formatNumber(data.latest?.power_score ?? null, 1)} note="Snapshot může být prázdný, aktuální skóre se počítá živě." />
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
              <h2 className="text-base font-semibold text-slate-950">Historie vývoje</h2>
              <p className="mt-1 text-sm text-slate-600">Poslední uložené snapshoty z tabulky statistik. Režim je pouze pro čtení.</p>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-3 py-3">Datum</th>
                      <th className="px-3 py-3 text-right">AW věk</th>
                      <th className="px-3 py-3 text-right">AW skóre</th>
                      <th className="px-3 py-3 text-right">Přesnost</th>
                      <th className="px-3 py-3 text-right">Power skóre</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.history.map((row) => (
                      <tr key={row.snapshot_date} className="hover:bg-slate-50/80">
                        <td className="px-3 py-3 font-medium text-slate-900">{formatDate(row.snapshot_date)}</td>
                        <td className="px-3 py-3 text-right text-slate-700">{formatNumber(row.aw_age, 1)}</td>
                        <td className="px-3 py-3 text-right text-slate-700">{formatNumber(row.aw_score_norm_pct, 1)} %</td>
                        <td className="px-3 py-3 text-right text-slate-700">{formatNumber(row.avg_accuracy_pct, 1)} %</td>
                        <td className="px-3 py-3 text-right text-slate-700">{formatNumber(row.power_score, 1)}</td>
                      </tr>
                    ))}

                    {data.history.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-slate-500">
                          Uživatel zatím nemá uloženou historii vývoje.
                        </td>
                      </tr>
                    ) : null}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
