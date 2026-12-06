"use client";

/**
 * Social and passwordless entry points for public AgeWinners auth screens.
 * OAuth configuration remains in Supabase; this component never stores provider tokens.
 */

import { useState } from "react";
import { sendMagicLink, signInWithSocialProvider } from "@/lib/api/auth";

type AuthProviderButtonsProps = {
  email: string;
  tone?: "dark" | "light";
};

function readableAuthError(error: unknown) {
  const message = error instanceof Error ? error.message : "Přihlášení se nepovedlo.";
  if (/provider.*(not enabled|disabled)|unsupported provider/i.test(message)) {
    return "Tento způsob přihlášení zatím není aktivní. Zkuste prosím e-mail a heslo.";
  }
  return message;
}

export default function AuthProviderButtons({ email, tone = "dark" }: AuthProviderButtonsProps) {
  const [pending, setPending] = useState<"google" | "azure" | "magic" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function startSocial(provider: "google" | "azure") {
    setMessage(null);
    setPending(provider);
    try {
      await signInWithSocialProvider(provider);
    } catch (error) {
      setMessage(readableAuthError(error));
      setPending(null);
    }
  }

  async function startMagicLink() {
    const normalizedEmail = email.trim();
    if (!normalizedEmail || !normalizedEmail.includes("@")) {
      setMessage("Pro e-mailový odkaz nejdřív zadejte platný e-mail.");
      return;
    }

    setMessage(null);
    setPending("magic");
    try {
      await sendMagicLink(normalizedEmail);
      setMessage("Odkaz pro přihlášení jsme poslali na váš e-mail.");
    } catch (error) {
      setMessage(readableAuthError(error));
    } finally {
      setPending(null);
    }
  }

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        onClick={() => void startSocial("google")}
        disabled={pending !== null}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/30 bg-white px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#98f398] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span aria-hidden="true" className="font-extrabold text-[#4285F4]">G</span>
        {pending === "google" ? "Přesměrovávám..." : "Pokračovat přes Google"}
      </button>
      <button
        type="button"
        onClick={() => void startSocial("azure")}
        disabled={pending !== null}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/30 bg-white px-4 py-3 text-sm font-bold text-slate-900 transition hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-[#98f398] disabled:cursor-not-allowed disabled:opacity-60"
      >
        <span aria-hidden="true" className="grid grid-cols-2 gap-px text-[9px] leading-none text-[#00A4EF]"><span>■</span><span className="text-[#7FBA00]">■</span><span className="text-[#FFB900]">■</span><span className="text-[#F25022]">■</span></span>
        {pending === "azure" ? "Přesměrovávám..." : "Pokračovat přes Microsoft"}
      </button>
      <button
        type="button"
        onClick={() => void startMagicLink()}
        disabled={pending !== null}
        className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-[#98f398] disabled:cursor-not-allowed disabled:opacity-60 ${
          tone === "dark"
            ? "border border-white/35 bg-white/10 text-white hover:bg-white/18"
            : "border border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100"
        }`}
      >
        {pending === "magic" ? "Odesílám odkaz..." : "Poslat odkaz pro přihlášení e-mailem"}
      </button>
      {message ? <p className={`text-center text-xs leading-5 ${tone === "dark" ? "text-white/88" : "text-slate-600"}`}>{message}</p> : null}
    </div>
  );
}
