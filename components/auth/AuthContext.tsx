/**
 * File: components/auth/AuthContext.tsx
 *
 * Purpose:
 * - Central auth context for the app (session + userId).
 * - Pages should use this instead of calling supabase.auth.getSession() repeatedly.
 *
 * Why:
 * - Prevents "Ověřuji přihlášení…" stuck states during client-side navigation.
 */

"use client";

import React, { createContext, useContext, useMemo } from "react";
import type { Session } from "@supabase/supabase-js";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";
import { IntroductoryGuessModeProvider } from "@/components/auth/IntroductoryGuessMode";

type AuthContextValue = {
  session: Session | null;
  userId: string | null;
  isLoggedIn: boolean;
  isPrivilegedViewer: boolean;
  isDemoSession: boolean;
};

const AuthContext = createContext<AuthContextValue>({
  session: null,
  userId: null,
  isLoggedIn: false,
  isPrivilegedViewer: false,
  isDemoSession: false,
});

export function AuthProvider({
  session,
  isPrivilegedViewer = false,
  isDemoSession = false,
  children,
}: {
  session: Session | null;
  isPrivilegedViewer?: boolean;
  isDemoSession?: boolean;
  children: React.ReactNode;
}) {
  const value = useMemo<AuthContextValue>(() => {
    const userId = session?.user?.id ?? null;
    return { session, userId, isLoggedIn: !!userId, isPrivilegedViewer, isDemoSession };
  }, [isDemoSession, isPrivilegedViewer, session]);

  return <AuthContext.Provider value={value}>
    {isCloudflareBackend && value.userId && !isDemoSession
      ? <IntroductoryGuessModeProvider key={value.userId}>{children}</IntroductoryGuessModeProvider>
      : children}
  </AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}
