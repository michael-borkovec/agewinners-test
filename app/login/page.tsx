"use client";

/**
 * File: app/login/page.tsx
 * Description:
 * - Login/signup landing page with a conversion-focused hero.
 * - Authenticates users through the active AgeWinners auth backend.
 * - Redirects successful login to the home feed.
 * - Presents the AgeWinners photo collage alongside the sign-in form.
 */

import PasswordInput from "@/components/PasswordInput";
import ContextHelp from "@/components/help/ContextHelp";
import { useState } from "react";
import Link from "next/link";
import { DEMO_PATH, isDemoEmail } from "@/lib/demo-account";
import { useRouter, useSearchParams } from "next/navigation";
import AuthProviderButtons from "@/components/auth/AuthProviderButtons";
import FirstGuessPreview from "@/components/auth/FirstGuessPreview";
import { signInWithEmail } from "../../lib/api/auth";

const LOGIN_ATTEMPT_MESSAGES = [
  "Tipuj raději věk, heslo ale potřebujeme přesně 🙂",
  "👉\nSnaha se cení, ale zatím to nesedí 😉",
  "👉\nPořád to není ono. Nechceš si heslo obnovit?",
  "👉\nPošli si nové heslo a pojďme dál 👍",
] as const;

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "Přihlášení se nepovedlo.";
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

function getOAuthErrorMessage(errorCode: string | null) {
  if (errorCode === "account_not_linked") {
    return "Tento Google nebo Microsoft účet se nepodařilo propojit. Ujistěte se, že používáte stejný ověřený e-mail jako u svého účtu AgeWinners.";
  }
  if (errorCode === "provider_not_found") {
    return "Tento způsob přihlášení zatím není aktivní. Použijte prosím e-mail a heslo.";
  }
  if (errorCode === "invalid_code") {
    return "Přihlášení přes externí účet se nepodařilo dokončit. Zkuste to prosím znovu.";
  }
  return null;
}

export default function LoginPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedAttempts, setFailedAttempts] = useState(0);
  const oauthError = getOAuthErrorMessage(searchParams?.get("error") ?? null);

  async function handleLogin(event?: React.FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    setError(null);

    const emailValidationMessage = getEmailValidationMessage(email);
    if (emailValidationMessage) {
      setError(emailValidationMessage);
      return;
    }

    if (!password) {
      setError("Zadej prosím heslo.");
      return;
    }

    setLoading(true);
    try {
      await signInWithEmail({ email: email.trim(), password });
      setFailedAttempts(0);
      router.replace(isDemoEmail(email) ? DEMO_PATH : "/");
    } catch (e: unknown) {
      console.error(e);
      const message = getErrorMessage(e);

      if (/email not (confirmed|verified)/i.test(message)) {
        setError("Nejdříve prosím potvrď svůj e-mail.");
      } else {
        const nextFailedAttempts = Math.min(failedAttempts + 1, LOGIN_ATTEMPT_MESSAGES.length);
        setFailedAttempts(nextFailedAttempts);
        setError(LOGIN_ATTEMPT_MESSAGES[nextFailedAttempts - 1]);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="aw-auth-surface min-h-screen text-white">
      <section className="mx-auto grid min-h-screen w-full max-w-7xl content-center gap-8 px-5 py-10 sm:px-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-x-12 lg:px-12">
        <div className="max-w-[500px] space-y-6">
          <div className="space-y-4">
            <h1 className="max-w-[11ch] text-5xl font-extrabold leading-tight tracking-normal text-white drop-shadow-[0_3px_16px_rgba(0,0,0,0.55)] sm:text-6xl lg:text-7xl">
              Na kolik let tipnou tebe?
            </h1>

            <p className="max-w-[500px] text-xl font-medium leading-8 text-white/90 drop-shadow-[0_2px_12px_rgba(0,0,0,0.5)] sm:text-2xl">
              Přidej fotku, nech ostatní hádat tvůj věk
              <br />
              a sleduj, jak se tvůj AW věk mění v čase.
            </p>

          </div>

          <Link href="/register" className="inline-flex min-h-11 items-center font-semibold text-[#b4f6b4] underline underline-offset-4 hover:text-white">
            Vytvořit profil
          </Link>
          <FirstGuessPreview />
        </div>

        <div className="flex w-full justify-center lg:row-span-2 lg:items-center lg:justify-end">
          <div className="w-full max-w-[430px] rounded-lg border border-white/12 bg-black/45 p-6 shadow-2xl shadow-black/45 backdrop-blur-md sm:p-7">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="text-2xl font-bold text-white">Už máte účet?</h2>
              <ContextHelp topic="login" />
            </div>

            <form className="mt-6 space-y-5" onSubmit={handleLogin} noValidate>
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

              <div className="block text-sm font-medium text-white/90">
                <label htmlFor="login-password-1">Heslo</label>
                <PasswordInput
                  id="login-password-1"
                  wrapperClassName="mt-2"
                  className="w-full rounded-lg border border-white/20 bg-white/78 px-4 py-3 text-slate-950 outline-none transition placeholder:text-slate-500 focus:border-[#32CD32] focus:bg-white focus:ring-2 focus:ring-[#32CD32]/40"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                />
              </div>

              <div className="border-t border-white/20 pt-4">
                <AuthProviderButtons email={email} />
              </div>

              {error || oauthError ? (
                <div className="space-y-3 rounded-lg bg-red-500/15 px-3 py-2 text-sm font-medium text-red-100">
                  <p className="whitespace-pre-line">{error ?? oauthError}</p>
                  {failedAttempts >= 4 ? (
                    <Link
                      href="/forgot-password"
                      className="inline-flex rounded-lg bg-white/95 px-4 py-2 text-sm font-bold text-slate-950 transition hover:bg-white focus:outline-none focus:ring-2 focus:ring-[#98f398]"
                    >
                      Obnovit heslo
                    </Link>
                  ) : null}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#32CD32] py-3 text-base font-bold text-white shadow-lg shadow-black/25 transition hover:-translate-y-0.5 hover:bg-[#28b828] focus:outline-none focus:ring-2 focus:ring-[#98f398] focus:ring-offset-2 focus:ring-offset-black disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
              >
                {loading ? "Přihlašuji..." : "Přihlásit se"}
              </button>

              <p className="text-center text-sm text-white/88">
                Nemáš účet?{" "}
                <Link href="/register" className="font-bold text-[#98f398] underline underline-offset-4 hover:text-white">
                  Vytvořit profil
                </Link>
              </p>

              <p className="text-center text-sm text-white/82">
                <Link href="/forgot-password" className="font-semibold text-white/90 underline underline-offset-4 hover:text-[#98f398]">
                  Klikni zde pro obnovení hesla
                </Link>
              </p>
              <p className="text-center text-sm text-white/82">
                <Link href={DEMO_PATH} className="font-semibold text-white/90 underline underline-offset-4 hover:text-[#98f398]">
                  Vstoupit do DEMO
                </Link>
              </p>
            </form>
          </div>
        </div>
        {/* Static WebP is served directly by Next.js and Cloudflare. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/login-collage.webp"
          alt="Setkání různých generací v jedenácti každodenních situacích"
          width={1624}
          height={768}
          className="h-auto w-full rounded-xl"
        />
      </section>
    </main>
  );
}
