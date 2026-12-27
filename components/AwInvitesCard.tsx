/**
 * AW invite sharing card
 * Main responsibilities
 * - Show the current user's short referral link.
 * - Provide a small editable invitation text with copy actions.
 * Related APIs, components, or modules
 * - lib/api/referrals
 * - app/profile/basic/page.tsx
 */

"use client";

import { InviteTools } from "@/components/social/InviteTools";
import { useAuth } from "@/components/auth/AuthContext";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import HelpIconButton from "@/components/HelpIconButton";
import {
  buildReferralUrl,
  getMyReferralOverview,
  type ReferralOverview,
} from "@/lib/api/referrals";

function formatPower(value: number) {
  return Number.isFinite(value) ? value.toFixed(1) : "0.0";
}

export default function AwInvitesCard() {
  const [overview, setOverview] = useState<ReferralOverview | null>(null);
  const { isDemoSession } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const referralUrl = useMemo(
    () => (overview?.slug ? buildReferralUrl(overview.slug) : ""),
    [overview?.slug],
  );

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const data = await getMyReferralOverview();
        if (cancelled) return;
        setOverview(data);
      } catch (loadError) {
        if (!cancelled)
          setError(
            loadError instanceof Error
              ? loadError.message
              : "AW pozvánky se nepodařilo načíst.",
          );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div
      id="aw-invites"
      className="scroll-mt-36 rounded-2xl bg-emerald-50/60 p-5"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start justify-between gap-3 sm:flex-1">
          <h2 className="text-base font-bold text-slate-950">AW pozvánky</h2>
          <HelpIconButton
            title="Nápověda: AW pozvánky"
            modalTitle="AW pozvánky"
            helpText="Pozvi známé do AW. Když se zaregistrují, nahrají fotku a dají 10 tipů, získáš na 30 dní bonus do Power skóre."
            className="-mt-2 shrink-0"
            iconClassName="h-4 w-4"
            breadcrumbs={[
              { label: "Můj profil", href: "/profile" },
              { label: "Profilová karta", href: "/profile/basic" },
              { label: "AW pozvánky" },
            ]}
          />
        </div>
        <Link
          href="/stats?section=aw-invites"
          className="text-sm font-bold text-emerald-700 hover:underline"
        >
          Přehled pozvánek
        </Link>
      </div>

      {loading ? (
        <div className="mt-4 rounded-xl bg-white/70 p-3 text-sm text-slate-600">
          Načítám AW odkaz...
        </div>
      ) : null}
      {error ? (
        <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}

      {!loading && !error && overview ? (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl bg-white/80 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Aktivní bonus
              </div>
              <div className="mt-1 text-lg font-black text-slate-950">
                +{formatPower(overview.activeBonusScore)}
              </div>
            </div>
            <div className="rounded-xl bg-white/80 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Aktivní pozvánky
              </div>
              <div className="mt-1 text-lg font-black text-slate-950">
                {overview.activeCount}/10
              </div>
            </div>
            <div className="rounded-xl bg-white/80 p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Registrace
              </div>
              <div className="mt-1 text-lg font-black text-slate-950">
                {overview.totalUsedCount}
              </div>
            </div>
          </div>

          {isDemoSession ? (
            <p>V demu se osobní pozvánky nevytvářejí.</p>
          ) : (
            <InviteTools url={referralUrl} />
          )}
        </div>
      ) : null}
    </div>
  );
}
