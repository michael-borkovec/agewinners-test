"use client";

/**
 * File purpose
 * - Public password update page opened from Supabase recovery links.
 * - Saves a new password through the active Supabase recovery session.
 * - Related APIs, components, or modules
 *   - lib/api/auth.ts
 *   - app/forgot-password/page.tsx
 */

import PublicAuth from "@/components/auth/PublicAuth";
import PasswordInput from "@/components/PasswordInput";
import ContextHelp from "@/components/help/ContextHelp";
import { useState } from "react";
import Link from "next/link";
import { signOut, updatePassword } from "@/lib/api/auth";

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Heslo se nepodařilo změnit.";
}

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [passwordAgain, setPasswordAgain] = useState("");
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Nové heslo musí mít alespoň 8 znaků.");
      return;
    }

    if (password !== passwordAgain) {
      setError("Hesla se neshodují.");
      return;
    }

    setLoading(true);
    try {
      await updatePassword(password);
      await signOut();
      setDone(true);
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
            <h1 className="text-2xl font-bold">Nastavit nové heslo</h1>
            <ContextHelp topic="reset" />
          </div>

          {done ? (
            <div className="mt-5 space-y-5">
              <p className="text-sm leading-6 text-white/84">Heslo je změněné. Teď se můžeš bezpečně přihlásit.</p>
              <Link
                href="/login"
                className="aw-entry-primary"
              >
                Přejít na přihlášení
              </Link>
            </div>
          ) : (
            <form className="mt-4 space-y-4" onSubmit={handleSubmit}>
              <div className="block text-sm font-medium text-white/90">
                <label htmlFor="reset-password-password-1">Nové heslo</label>
                <PasswordInput
                  id="reset-password-password-1"
                  wrapperClassName="mt-2"
                  className="w-full rounded-lg border border-white/20 bg-white/78 px-4 py-3 text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-[#32CD32] focus:bg-white focus:ring-2 focus:ring-[#32CD32]/40"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="min. 8 znaků"
                  autoComplete="new-password"
                />
              </div>

              <div className="block text-sm font-medium text-white/90">
                <label htmlFor="reset-password-password-2">Nové heslo znovu</label>
                <PasswordInput
                  id="reset-password-password-2"
                  wrapperClassName="mt-2"
                  className="w-full rounded-lg border border-white/20 bg-white/78 px-4 py-3 text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-[#32CD32] focus:bg-white focus:ring-2 focus:ring-[#32CD32]/40"
                  value={passwordAgain}
                  onChange={(e) => setPasswordAgain(e.target.value)}
                  placeholder="zopakuj heslo"
                  autoComplete="new-password"
                />
              </div>

              {error ? <p className="rounded-lg bg-red-500/15 px-3 py-2 text-sm font-medium text-red-100">{error}</p> : null}

              <button
                type="submit"
                disabled={loading}
                className="aw-entry-primary"
              >
                {loading ? "Ukládám..." : "Uložit nové heslo"}
              </button>
            </form>
          )}
        </div>
      </section>
    </PublicAuth>
  );
}
