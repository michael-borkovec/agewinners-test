/** D1 social profile editor with a live view of the saved audience. */
"use client";
import { useEffect, useState } from "react";
import { ProfileHero } from "@/app/profile/components/ProfileSurface";
import { useAuth } from "@/components/auth/AuthContext";
import { readLinks, profileUrl, type SocialLink } from "@/lib/social/profiles";
import { LinkChips } from "./SocialProfiles";
import LinkEditor from "./LinkEditor";
export default function SocialEditor() {
  const { isDemoSession } = useAuth();
  const [links, setLinks] = useState<SocialLink[]>([]),
    [preview, setPreview] = useState<"contacts" | "everyone">("contacts"),
    [status, setStatus] = useState("Načítám profily…");
  useEffect(() => {
    const c = new AbortController();
    fetch("/api/cloudflare/profile/me", { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const { profile } = (await r.json()) as {
          profile?: Record<string, unknown>;
        };
        if (!profile) throw Error();
        setLinks(readLinks(profile));
        setStatus("");
      })
      .catch(() => {
        if (!c.signal.aborted)
          setStatus("Profil se nepodařilo načíst. Obnov stránku.");
      });
    return () => c.abort();
  }, []);
  const visible = links.filter(
    (l) =>
      profileUrl(l.id, l.url) &&
      (l.audience === "everyone" || l.audience === preview),
  );
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-3 sm:p-6">
      <ProfileHero
        title="Sociální sítě"
        description="Vyber si, kde tě ostatní najdou. Viditelnost nastavíš pro každou síť zvlášť."
      />
      <div className="flex flex-wrap items-center gap-3 text-sm font-bold text-emerald-900">
        <a href="#profiles" className="rounded-lg bg-emerald-100 p-3">
          Moje profily
        </a>
        <a href="/profile/basic#aw-invites" className="p-3 underline">
          Sdílení a pozvánky
        </a>
        <a className="p-3 underline" href="/stats?section=power-score">
          Karty výsledků
        </a>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[1.65fr_1fr]">
        <section
          id="profiles"
          className="min-w-0 rounded-2xl border border-emerald-100 bg-white p-4 text-sm text-slate-900"
        >
          <h2 className="text-lg font-bold">Odkazy na profilu</h2>
          <p className="mt-1 text-slate-600">
            Přidáním odkazu nepovoluješ přístup ke svému účtu. Odkazy nemají
            vliv na Power Score ani titul AgeWinner.
          </p>
          {isDemoSession && <p>V demu jsou odkazy jen pro čtení.</p>}
          <p role="status" className="text-emerald-800">
            {status}
          </p>
          {[...links]
            .sort((a, b) => Number(!!b.url) - Number(!!a.url))
            .map((link) => (
              <LinkEditor
                key={link.id}
                link={link}
                disabled={isDemoSession}
                saved={(item) => {
                  setLinks((ls) =>
                    ls.map((l) => (l.id === item.id ? item : l)),
                  );
                  setStatus("Změny uloženy.");
                }}
              />
            ))}
        </section>
        <aside className="min-w-0 space-y-3 rounded-2xl border border-emerald-100 bg-white p-4 text-sm text-slate-900 lg:sticky lg:top-36">
          <h2 className="text-lg font-bold">Jak mě vidí ostatní</h2>
          <select
            aria-label="Zobrazit jako"
            className="min-h-11 w-full rounded-xl border border-[#78988b] bg-white px-3"
            value={preview}
            onChange={(e) =>
              setPreview(e.target.value as "contacts" | "everyone")
            }
          >
            <option value="contacts">Moje spojení</option>
            <option value="everyone">Jiný člen AW</option>
          </select>
          {visible.length ? (
            <LinkChips links={visible} />
          ) : (
            <p>Žádné viditelné odkazy.</p>
          )}
          <p className="text-slate-600">
            Náhled ukazuje uložené odkazy. Web a veřejný e-mail nastavíš v{" "}
            <a className="text-emerald-800 underline" href="/profile/privacy">
              Soukromí
            </a>
            .
          </p>
        </aside>
      </div>
    </div>
  );
}
