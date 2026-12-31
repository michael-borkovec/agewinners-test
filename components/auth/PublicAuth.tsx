/**
 * Shared public entry layout for authentication and demo screens.
 * Keeps branding and navigation outside individual forms.
 */
import type { ReactNode } from "react";
import Link from "next/link";
import "./public-auth.css";

export default function PublicAuth({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <main className="aw-auth-surface aw-entry min-h-screen text-white">
      <div className="mx-auto max-w-6xl px-4 pt-5 pb-16 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-3 pr-12">
          <div className="relative text-left">
            <Link href="/" className="flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/aw-v4.svg"
                alt=""
                width={56}
                height={32}
                className="w-10 sm:w-14"
              />
              <span className="text-xl font-semibold leading-tight sm:text-[1.88rem] [html[data-aw-theme=light]_&]:text-slate-800">
                Age<span className="text-[#32CD32]">Winners</span>
              </span>
            </Link>
            <nav
              aria-label="Informace o AgeWinners"
              className="mt-1 flex gap-2 text-[10px] italic sm:ml-16 sm:whitespace-nowrap"
            >
              <Link className="hover:underline" href="/about">
                O nás
              </Link>
              <Link className="hover:underline" href="/help">
                Nápověda
              </Link>
              <Link className="hover:underline" href="/privacy-terms">
                Soukromí &amp; podmínky
              </Link>
            </nav>
          </div>
          {action}
        </header>
        {children}
      </div>
    </main>
  );
}
