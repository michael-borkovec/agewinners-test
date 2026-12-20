"use client";

/**
 * File: components/AuthBar.tsx
 * Description:
 *  Malá lišta pro přihlášení/odhlášení + info o userovi.
 *
 * Fixes:
 * - email state stays in sync (listens to auth changes)
 * - logout redirects using router.replace("/login") + router.refresh()
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/api/auth";
import { getCloudflareBrowserSession, isCloudflareBackend } from "@/lib/cloudflare/client-auth";

async function getLegacySupabase() {
  return (await import("@/lib/supabaseClient")).supabase;
}

export function AuthBar() {
  const router = useRouter();
  const [email, setEmail] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;

    const sync = async () => {
      if (isCloudflareBackend) {
        const session = await getCloudflareBrowserSession();
        if (!alive) return;
        setEmail(session?.user.email ?? null);
        return;
      }
      const supabase = await getLegacySupabase();
      const { data } = await supabase.auth.getUser();
      if (!alive) return;
      setEmail(data.user?.email ?? null);
    };

    sync();

    if (isCloudflareBackend) return () => { alive = false; };

    let unsubscribeLegacyAuth: () => void = () => undefined;
    void getLegacySupabase().then((supabase) => {
      if (!alive) return;
      const { data: sub } = supabase.auth.onAuthStateChange(() => void sync());
      unsubscribeLegacyAuth = () => sub.subscription.unsubscribe();
    });

    return () => {
      alive = false;
      unsubscribeLegacyAuth();
    };
  }, []);

  async function handleLogout() {
    await signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <div className="flex items-center justify-between bg-white rounded-2xl shadow p-3">
      <div className="text-sm text-gray-600">
        {email ? (
          <>
            Přihlášen: <span className="font-semibold">{email}</span>
          </>
        ) : (
          <>Nepřihlášen</>
        )}
      </div>

      <div className="flex gap-2">
        {!email ? (
          <>
            <a className="text-sm underline" href="/login">
              Login
            </a>
            <a className="text-sm underline" href="/register">
              Register
            </a>
          </>
        ) : (
          <button onClick={handleLogout} className="text-sm font-semibold px-3 py-1.5 rounded-lg bg-gray-200 hover:bg-gray-300">
            Logout
          </button>
        )}
      </div>
    </div>
  );
}
