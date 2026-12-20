/**
 * Public analytics consent controls and SPA page measurement.
 * Loads Google only after opt-in; coordinates lib/analytics and root layout.
 */
"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { CONSENT_EVENT, CONSENT_KEY, isAnalyticsHost, readAnalyticsConsent, setAnalyticsEnabled, trackAnalyticsEvent, trackPage } from "@/lib/analytics";

export default function AnalyticsConsent() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [production, setProduction] = useState(false);
  const reopen = useRef(false);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (pathname !== "/inspirace" || !visible) {
      setSlot(null);
      return;
    }
    const locate = () => setSlot(document.getElementById("storyConsent"));
    locate();
    const observer = new MutationObserver(locate);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname, visible]);
  useEffect(() => {
    if(slot && visible && reopen.current){
      reopen.current=false;
      slot.scrollIntoView({block:"center"});
    }
  },[slot,visible]);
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
  const banner = (
        <section aria-label="Souhlas s analytikou" className={`${pathname === "/inspirace" ? "" : "fixed inset-x-2 bottom-2 z-[100]"} mx-auto max-h-[45dvh] overflow-auto max-w-xl rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl`}>
          <p className="text-sm">Povolíš analytické cookies Google Analytics pro měření návštěvnosti? Souhlas můžeš kdykoli odvolat. <a href="/privacy-terms#analytics" className="underline">Podrobnosti</a></p><div className="mt-2 flex gap-2 text-sm">
            <button type="button" onClick={() => choose(false)} className="min-h-11 flex-1 rounded-xl border border-slate-400 px-2 py-2 font-medium">Odmítnout analytiku</button>
            <button type="button" onClick={() => choose(true)} className="min-h-11 flex-1 rounded-xl border border-slate-400 px-2 py-2 font-medium">Povolit analytiku</button>
          </div>
        </section>
  );
  return (
    <>
      <button type="button" className="mx-auto block px-3 py-4 text-xs underline" onClick={() => {
        setVisible(true);
        reopen.current=pathname==="/inspirace";
        if(slot) slot.scrollIntoView({block:"center"});
      }}>
        Nastavení cookies
      </button>
      {visible && (slot?.isConnected && pathname === "/inspirace" ? createPortal(banner,slot) : banner)}
    </>
  );
}
