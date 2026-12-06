/**
 * Shows the owner's photographs included in a historical AW chart point.
 * Uses the authenticated stats API and links to the existing photo detail.
 */

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getMyAwAgePointPhotos, type AwAgePointPhoto } from "@/lib/api/stats";

export default function AwAgePointPhotos({
  date, tags, includeExperimental,
}: {
  date: string;
  tags: string[];
  includeExperimental: boolean;
}) {
  const [result, setResult] = useState<AwAgePointPhoto[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void getMyAwAgePointPhotos(date, { tags, includeExperimental }, controller.signal)
      .then((photos) => {
        if (!controller.signal.aborted) setResult(photos);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [date, tags, includeExperimental]);

  return (
    <section className="mt-4 border-t border-slate-200 pt-3" aria-label="Započtené fotky">
      <h3 className="text-sm font-semibold text-slate-900">Započtené fotky</h3>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-rose-700">Fotky se nepodařilo načíst. Zkus detail bodu otevřít znovu.</p>
      ) : result === null ? (
        <p role="status" className="mt-2 text-sm text-slate-600">Načítám fotky…</p>
      ) : result.length === 0 ? (
        <p className="mt-2 text-sm text-slate-600">Pro tento bod už nejsou dostupné žádné započtené fotky. Zkus obnovit graf.</p>
      ) : (
        <ul className="mt-2 grid grid-cols-2 gap-2">
          {result.map((photo) => (
            <li key={photo.id}>
              <Link href={`/profile/photos/${photo.id}`} className="block rounded-lg bg-slate-50 p-2 text-sm text-emerald-800 hover:bg-emerald-50 focus-visible:ring-2 focus-visible:ring-emerald-600">
                {/* The private media route verifies access for each photo. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/cloudflare/media/${photo.id}?size=thumb`}
                  alt=""
                  loading="lazy"
                  className="mb-1 h-20 w-full rounded object-contain"
                  onError={({ currentTarget }) => {
                    if (currentTarget.src.endsWith("?size=thumb")) currentTarget.src = `/api/cloudflare/media/${photo.id}`;
                  }}
                />
                Fotka z {new Date(photo.taken_at).toLocaleDateString("cs-CZ", { timeZone: "UTC" })}
                <span className="block text-xs text-slate-600">Tipů s uloženou vahou: {photo.guesses_used}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
