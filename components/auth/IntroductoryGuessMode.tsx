/**
 * Account-level guidance for age guessing, including milestone prompts and profile settings.
 */
"use client";

import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import AwButton from "@/components/AwButton";

const endpoint = "/api/cloudflare/profile/introductory-mode";
const refreshEvent = "aw-age-guess-saved";
const settingsHref = "/profile/basic#uvodni-rezim";

type Preference = { enabled: boolean; pendingMilestone: number | null };
type Mode = {
  preference: Preference | null;
  saving: boolean;
  error: string;
  save: (enabled: boolean, milestone?: number) => Promise<void>;
};

const ModeContext = createContext<Mode | null>(null);

export function useIntroductoryGuessMode() {
  return useContext(ModeContext);
}

export function IntroductoryGuessModeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<Preference | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const version = useRef(0);
  const savingRef = useRef(false);

  const refresh = useCallback(async () => {
    if (savingRef.current) return;
    const requestVersion = ++version.current;
    try {
      const response = await fetch(endpoint, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const next: Preference = await response.json();
      if (version.current === requestVersion) {
        setPreference(next);
        setError("");
      }
    } catch {
      if (version.current === requestVersion) setError("Úvodní režim se nepodařilo načíst.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    window.addEventListener(refreshEvent, refresh);
    window.addEventListener("focus", refresh);
    return () => {
      version.current += 1;
      window.removeEventListener(refreshEvent, refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [refresh]);

  async function save(enabled: boolean, milestone?: number) {
    if (savingRef.current) return;
    savingRef.current = true;
    version.current += 1;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled, milestone }),
      });
      if (!response.ok) throw new Error();
      setPreference(await response.json() as Preference);
    } catch {
      setError("Volbu se nepodařilo uložit. Zkus to prosím znovu.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return <ModeContext.Provider value={{ preference, saving, error, save }}>
    {children}
    {preference?.pendingMilestone != null && <MilestoneDialog milestone={preference.pendingMilestone} />}
  </ModeContext.Provider>;
}

function MilestoneDialog({ milestone }: { milestone: number }) {
  const mode = useIntroductoryGuessMode();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
    const element = dialog.current;
    return () => element?.close();
  }, []);

  if (!mode) return null;

  return <dialog ref={dialog} aria-labelledby="introductory-mode-question"
    className="m-auto max-h-[90dvh] w-[min(28rem,calc(100%_-_2rem))] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl backdrop:bg-black/60"
    onCancel={event => { event.preventDefault(); void mode.save(true, milestone); }}>
    <h2 id="introductory-mode-question" className="text-lg font-bold">Vidím, že tipování ti jde. Můžu ti vypnout nápovědy pro začátečníky?</h2>
    <p className="mt-3 text-sm text-slate-700">
      Nápovědy pro začátečníky si můžeš znovu aktivovat v <Link href={settingsHref}
        className="font-semibold text-emerald-800 underline underline-offset-2"
        onClick={() => void mode.save(true, milestone)}>nastavení svého profilu</Link>.
    </p>
    {mode.error && <p role="alert" className="mt-3 text-sm text-rose-700">{mode.error}</p>}
    <div className="mt-5 flex flex-wrap justify-end gap-2">
      <AwButton disabled={mode.saving} onClick={() => void mode.save(true, milestone)}>Ne</AwButton>
      <AwButton variant="primary" disabled={mode.saving} onClick={() => void mode.save(false, milestone)}>Ano</AwButton>
    </div>
  </dialog>;
}

export function IntroductoryGuessModeSetting() {
  const mode = useIntroductoryGuessMode();
  if (!mode) return null;

  return <section id="uvodni-rezim" className="scroll-mt-40 rounded-2xl bg-white p-5" aria-labelledby="uvodni-rezim-nadpis">
    <h2 id="uvodni-rezim-nadpis" className="text-lg font-bold text-slate-900">Úvodní režim</h2>
    <p className="mt-1 text-sm text-slate-600">Zobrazuje doprovodné texty při tipování věku ve Feedu.</p>
    {mode.preference && <label className="mt-3 flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-sm font-semibold">
      <input type="checkbox" checked={mode.preference.enabled} disabled={mode.saving}
        onChange={event => void mode.save(event.target.checked)} />
      Zobrazovat nápovědy pro začátečníky
    </label>}
    {mode.error && <p role="alert" className="mt-2 text-sm text-rose-700">{mode.error}</p>}
    {!mode.preference && !mode.error && <p role="status" className="mt-2 text-sm text-slate-600">Načítám nastavení…</p>}
  </section>;
}
