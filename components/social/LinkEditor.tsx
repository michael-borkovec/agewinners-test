/** Save one network at a time, keeping other networks and legacy URLs untouched. */
"use client";
import { useState } from "react";
import {
  audiences,
  networks,
  profileUrl,
  type SocialLink,
  type Audience,
} from "@/lib/social/profiles";
import { NetworkIcon } from "./SocialProfiles";
const btn =
  "min-h-11 rounded-xl bg-emerald-50 px-3 font-semibold text-emerald-900 hover:bg-emerald-100";
const input =
  "min-h-11 min-w-0 rounded-xl border border-[#78988b] bg-white px-3 text-slate-950";
export default function LinkEditor({
  link,
  disabled,
  saved,
}: {
  link: SocialLink;
  disabled: boolean;
  saved: (l: SocialLink) => void;
}) {
  const [edit, show] = useState(false),
    [raw, setRaw] = useState(link.url),
    [audience, setAudience] = useState(link.audience),
    [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const [id, label, host, example] = networks.find(([id]) => id === link.id)!;
  const url = profileUrl(id, raw);
  async function persist(value: string | null, a: Audience) {
    setBusy(true);
    fail("");
    try {
      const res = await fetch("/api/cloudflare/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "social",
          id,
          url: value ?? "",
          audience: a,
        }),
      });
      if (!res.ok)
        throw Error(
          ((await res.json().catch(() => null)) as { error?: string } | null)
            ?.error || "Změnu se nepodařilo uložit.",
        );
      saved({ id, url: value ?? "", audience: a });
      setRaw(value ?? "");
      setAudience(a);
      show(false);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Změnu se nepodařilo uložit.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="border-b border-slate-100 py-4 last:border-none">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-xl bg-emerald-50 p-2 text-emerald-900">
          <NetworkIcon id={id} />
        </span>
        <div className="min-w-0 flex-1">
          <b>{label}</b>
          <div className="truncate text-xs text-slate-600">
            {link.url.replace(/^https?:\/\//i, "") || "Bez odkazu"}
          </div>
        </div>
        {!edit && link.url && (
          <span className="text-xs font-semibold text-emerald-900">
            {audiences[link.audience]}
          </span>
        )}
        {!edit && (
          <button
            type="button"
            className={btn}
            disabled={disabled}
            onClick={() => {
              show(true);
              fail("");
            }}
            aria-label={(link.url ? "Upravit " : "Přidat ") + label}
          >
            {link.url ? "Upravit" : "+ Přidat"}
          </button>
        )}
      </div>
      {edit && (
        <form
          className="mt-4 grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (url) void persist(url, audience);
          }}
        >
          <label className="grid gap-1">
            Jméno nebo adresa profilu
            <input
              className={input}
              value={raw}
              disabled={busy}
              onChange={(e) => setRaw(e.target.value)}
              placeholder={host + "/" + example}
              maxLength={400}
              autoComplete="off"
              autoCapitalize="none"
            />
          </label>
          {url ? (
            <a
              className="break-all text-emerald-800 underline"
              href={url}
              rel="noopener noreferrer"
              target="_blank"
            >
              Zkontrolovat {url} ↗
            </a>
          ) : (
            raw && (
              <span role="alert">
                Zadej profil na {host}. Příklad{" "}
                {example.startsWith("in/") ? host + "/" : ""}
                {example}
              </span>
            )
          )}
          <label className="grid gap-1">
            Kdo uvidí odkaz
            <select
              className={input}
              disabled={busy}
              value={audience}
              onChange={(e) => setAudience(e.target.value as Audience)}
            >
              {Object.entries(audiences).map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              disabled={busy || !url}
              className="min-h-11 rounded-xl bg-[#92ef99] px-4 font-bold text-slate-950 disabled:opacity-50"
            >
              {busy ? "Ukládám…" : "Uložit"}
            </button>
            <button
              type="button"
              disabled={busy}
              className={btn}
              onClick={() => {
                show(false);
                setRaw(link.url);
                setAudience(link.audience);
                fail("");
              }}
            >
              Zrušit
            </button>
            {link.url && (
              <button
                type="button"
                className="ml-auto min-h-11 text-red-800"
                disabled={busy}
                onClick={() => {
                  if (window.confirm("Odebrat odkaz na " + label + "?"))
                    void persist(null, "private");
                }}
              >
                Odebrat
              </button>
            )}
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
