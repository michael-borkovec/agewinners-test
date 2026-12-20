/**
 * Public analytics consent controls and SPA page measurement.
 * Loads Google only after opt-in; coordinates lib/analytics and root layout.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { CONSENT_EVENT, CONSENT_KEY, isAnalyticsHost, readAnalyticsConsent, setAnalyticsEnabled, trackAnalyticsEvent, trackPage } from "@/lib/analytics";

export default function AnalyticsConsent() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [production, setProduction] = useState(false);
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    if (!isAnalyticsHost()) return;
    function sync() {
      setProduction(true);
      const consent = readAnalyticsConsent();
      setVisible(consent === null);
      setAnalyticsEnabled(consent === true);
      if (consent === true && lastPath.current === null) {
        trackPage(window.location.pathname);
        lastPath.current = window.location.pathname;
      }
      if (consent !== true) lastPath.current = null;
    }
    const initialSync = window.setTimeout(sync, 0);
    const expiryCheck = window.setInterval(sync, 60_000);
    function onStorage() {
      if (lastPath.current !== null && readAnalyticsConsent() !== true) {
        setAnalyticsEnabled(false);
        window.location.reload();
        return;
      }
      sync();
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener(CONSENT_EVENT, sync);
    window.addEventListener("focus", sync);
    return () => {
      window.clearTimeout(initialSync);
      window.clearInterval(expiryCheck);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(CONSENT_EVENT, sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  useEffect(() => {
    if (!production || !pathname || readAnalyticsConsent() !== true) return;
    if (lastPath.current !== pathname) {
      trackPage(pathname);
      lastPath.current = pathname;
    }
    let scrolled = false;
    function onScroll() {
      const height = document.documentElement.scrollHeight - window.innerHeight;
      if (!scrolled && height > 0 && window.scrollY / height >= 0.9) {
        scrolled = true;
        trackAnalyticsEvent("scroll_90");
      }
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [pathname, visible, production]);

  function choose(accepted: boolean) {
    const wasAccepted = readAnalyticsConsent() === true;
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ accepted, at: Date.now() })); }
    catch { return; } // No persisted consent means no analytics.
    setAnalyticsEnabled(accepted);
    setVisible(false);
    window.dispatchEvent(new Event(CONSENT_EVENT));
    if (wasAccepted && !accepted) window.location.reload();
  }

  if (!production) return null;
  return (
    <>
      <button type="button" className="fixed bottom-2 left-2 z-[90] rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 shadow" onClick={() => setVisible(true)}>
        Nastavení cookies
      </button>
      {visible && (
        <section aria-label="Souhlas s analytikou" className="fixed inset-x-3 bottom-14 z-[100] mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl">
          <h2 className="text-lg font-semibold">Pomůžete nám zlepšovat AgeWinners?</h2>
          <p className="mt-2 text-sm leading-6">S vaším souhlasem používáme Google Analytics a analytické cookies k měření návštěvnosti a používání webu. Souhlas je dobrovolný a kdykoli ho můžete odvolat v nastavení cookies. Bez souhlasu zůstávají aktivní pouze nezbytné funkce webu.</p>
          <a href="/privacy-terms#analytics" className="mt-2 inline-block text-sm underline">Podrobnosti o analytice</a>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={() => choose(false)} className="min-h-11 flex-1 rounded-xl border border-slate-400 px-4 py-2 font-medium">Odmítnout analytiku</button>
            <button type="button" onClick={() => choose(true)} className="min-h-11 flex-1 rounded-xl border border-slate-400 px-4 py-2 font-medium">Povolit analytiku</button>
          </div>
        </section>
      )}
    </>
  );
}
