/**
 * Explain missing photo periods below the AW timeline and link to photo uploads.
 * Reads owner-only coverage independently of chart filters and delayed results.
 */
"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/AuthContext";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";
import { photoAgeLabel, type PhotoGapSummary } from "@/lib/aw/photo-gaps";

export default function PhotoGapNote({ refreshKey }: { refreshKey: number }) {
  const { userId } = useAuth();
  const [result, setResult] = useState<{ owner: string; refreshKey: number; summary: PhotoGapSummary } | null>(null);
  useEffect(() => {
    if (!userId || !isCloudflareBackend) return;
    const controller = new AbortController();
    void fetch("/api/cloudflare/stats?action=photo-gaps", { credentials: "include", signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Photo coverage unavailable");
        return response.json() as Promise<{ summary: PhotoGapSummary | null }>;
      })
      .then(({ summary }) => {
        if (summary && !controller.signal.aborted) setResult({ owner: userId, refreshKey, summary });
      })
      .catch(() => { /* Optional guidance must not block the chart or claim missing photos on error. */ });
    return () => controller.abort();
  }, [userId, refreshKey]);

  const summary = result?.owner === userId && result.refreshKey === refreshKey ? result.summary : null;
  if (!summary || (!summary.missing.length && !summary.unrated.length)) return null;
  return <aside aria-label="Fotky pro úplnější vývoj" className="mt-4 rounded-xl border border-emerald-100 bg-emerald-50/60 p-4 text-sm text-slate-700">
    {summary.missing.length > 0 ? <>
      <h3 className="font-semibold text-slate-900">Doplň fotky z chybějících období</h3>
      <p className="mt-2">Ve tvých dostupných fotkách se známým datem chybí tato období věku: <strong>{summary.missing.map(photoAgeLabel).join(", ")}</strong>.</p>
      <p className="mt-2">Přidej z těchto let fotky s datem pořízení a zpřístupni je k hodnocení. Tipy ostatních pomohou doplnit obraz tvého vývoje i v těchto obdobích.</p>
      <Link href="/my-posts" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-[#32CD32] px-4 py-2 font-bold text-white hover:bg-[#28b828] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2">Přidej fotku z chybějícího období →</Link>
    </> : null}
    {summary.unrated.length > 0 ? <p className="mt-2">Z období věku <strong>{summary.unrated.map(photoAgeLabel).join(", ")}</strong> už fotky máš, ale zatím nemají žádné tipy. Není potřeba je nahrávat znovu.</p> : null}
    <p className="mt-3 text-xs text-slate-500">Přehled fotek od 16 let, včetně soukromých a experimentálních, nezávisí na filtru grafu. Probíhající rok věku vynecháváme. Mezera v křivce nemusí znamenat chybějící fotku.</p>
  </aside>;
}
