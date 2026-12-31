"use client";

/**
 * File purpose
 * - Public password reset request page.
 * - Sends a Supabase password recovery email.
 * - Related APIs, components, or modules
 *   - lib/api/auth.ts
 *   - app/login/page.tsx
 *   - app/reset-password/page.tsx
 */

import PublicAuth from "@/components/auth/PublicAuth";
import ContextHelp from "@/components/help/ContextHelp";
import { useState } from "react";
import Link from "next/link";
import { requestPasswordReset } from "@/lib/api/auth";

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Odkaz se nepodařilo odeslat.";
}

function getEmailValidationMessage(value: string) {
  const email = value.trim();

  if (!email) return "Zadej prosím e-mail.";
  if (/\s/.test(email)) return "E-mail nesmí obsahovat mezery.";
  if (!email.includes("@")) return "E-mail musí obsahovat znak „@“.";

  const parts = email.split("@");
  if (parts.length > 2) return "E-mail může obsahovat jen jeden znak „@“.";

  const [localPart, domainPart] = parts;
  if (!localPart) return "Před znakem „@“ musí být název schránky.";
  if (!domainPart) return "Za znakem „@“ musí být doména, například seznam.cz.";
  if (!domainPart.includes(".")) return "Za znakem „@“ chybí úplná doména, například seznam.cz.";
  if (domainPart.startsWith(".")) return "Doména za znakem „@“ nesmí začínat tečkou.";
  if (domainPart.endsWith(".")) return "Za tečkou v doméně ještě něco chybí.";

  return null;
}

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const emailValidationMessage = getEmailValidationMessage(email);
    if (emailValidationMessage) {
      setError(emailValidationMessage);
      return;
    }

    setLoading(true);
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (e: unknown) {
      console.error(e);
      setError(getErrorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PublicAuth>
      <section className="aw-entry-single">
        <div className="aw-entry-card">
          <div className="flex min-w-0 items-center gap-2">
            <h1 className="text-2xl font-bold">Obnova hesla</h1>
            <ContextHelp topic="recover" />
          </div>

          {sent ? (
            <div className="mt-5 space-y-5">
              <p className="text-sm leading-6 text-white/84">
                Pokud u nás tento e-mail existuje, poslali jsme na něj odkaz pro nastavení nového hesla.
              </p>
              <Link
                href="/login"
                className="aw-entry-primary"
              >
                Zpět na přihlášení
              </Link>
            </div>
          ) : (
            <form className="mt-4 space-y-4" onSubmit={handleSubmit} noValidate>
              <p className="text-sm leading-6 text-white/80">Zadej e-mail k účtu a pošleme ti bezpečný odkaz pro nastavení nového hesla.</p>

              <label className="block text-sm font-medium text-white/90">
                E-mail
                <input
                  className="mt-2 w-full rounded-lg border border-white/20 bg-white/78 px-4 py-3 text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-[#32CD32] focus:bg-white focus:ring-2 focus:ring-[#32CD32]/40"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  type="email"
                  autoComplete="email"
                />
              </label>

              {error ? <p className="rounded-lg bg-red-500/15 px-3 py-2 text-sm font-medium text-red-100">{error}</p> : null}

              <button
                type="submit"
                disabled={loading}
                className="aw-entry-primary"
              >
                {loading ? "Odesílám..." : "Obnovit heslo"}
              </button>

              <p className="text-center text-sm text-white/82">
                <Link href="/login" className="font-semibold text-white/90 underline underline-offset-4 hover:text-[#98f398]">
                  Zpět na přihlášení
                </Link>
              </p>
            </form>
          )}
        </div>
      </section>
    </PublicAuth>
  );
}
