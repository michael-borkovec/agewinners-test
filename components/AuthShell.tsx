/**
 * File: components/AuthShell.tsx
 *
 * Purpose:
 * - App shell (header navigation + sidebar + content)
 * - Auth gate: non-auth -> /login
 *
 * NEW:
 * - Provides AuthContext (session/userId) to all pages.
 *   Pages should NOT call supabase.auth.getSession() on their own.
 * - Keeps idle auto-logout after 2 hours (idle = no activity).
 * - Persists last activity timestamp to localStorage so it also works after reload / next day.
 * - Revalidates session on focus/visibility to avoid "login required until refresh".
 *
 * Sticky fix (IMPORTANT):
 * - Exposes CSS var --aw-topbar-h with the current header height.
 * - SectionHeaderFilter uses this var to stick BELOW the navbar (not hidden under it).
 *
 * Auth fix (2026-03):
 * - On initial load, local getSession() is NOT trusted as final truth.
 * - If session exists, validate it via supabase.auth.getUser().
 * - If server says user is not valid, clear local session and show only public auth page.
 */

"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */

import {useArticleCounts} from "@/hooks/useArticleCounts";
import { NAVIGATION_ICONS } from "@/lib/navigation-icons";
import Link from "next/link";
import ThemeToggle from "@/components/ThemeToggle";
import { useEffect, useState, useCallback, useRef } from "react";
import type { Session } from "@supabase/supabase-js";
import { usePathname, useRouter } from "next/navigation";
import { DEMO_PATH, isDemoEmail, setDemoBrowserSession } from "@/lib/demo-account";

import LeftSidebar from "@/components/LeftSidebar";
import { getMyProfile } from "@/lib/api/userProfiles";
import { AuthProvider } from "@/components/auth/AuthContext";
import { AwDialogProvider } from "@/components/AwDialog";
import { getMyAdminAlerts } from "@/lib/api/adminAlerts";
import { getMyUnreadNotificationCount } from "@/lib/api/notifications";
import { getMyUnreadMessageCount } from "@/lib/api/messages";
import { recordCurrentLoginSession } from "@/lib/api/loginHistory";
import {
  CLOUDFLARE_AUTH_CHANGED_EVENT,
  getCloudflareBrowserSession,
  isCloudflareBackend,
  signOutCloudflare,
} from "@/lib/cloudflare/client-auth";

// The legacy client must never become part of the Cloudflare browser bundle.
// Next.js loads it only while the temporary Supabase compatibility path is active.
async function getLegacySupabase() {
  return (await import("@/lib/supabaseClient")).supabase;
}

type AuthShellProps = {
  children: React.ReactNode;
};

type SidebarProfile = {
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  super_user?: boolean | null;
  role?: string | null;
};

type AppNavLinkProps = {
  href: string;
  label: string;
  iconPath: string;
  badgeCount?: number;
  badgeTone?: "emerald" | "rose";
  pathname: string;
  onClick?: () => void;
  compact?: boolean;
};

type AppNavItem = {
  href: string;
  label: string;
  iconPath: string;
  badgeKey?: "messages" | "notifications";
  badgeTone?: "emerald" | "rose";
};

const PROFILE_DROPDOWN_LINKS = [
  { href: "/profile/basic", label: "Profilová karta" },
  { href: "/profile/as-seen", label: "Jak mě vidí ostatní" },
  { href: "/profile/privacy", label: "Soukromí" },
  { href: "/notifications/settings", label: "Nastavení upozornění" },
  { href: "/profile/social", label: "Sociální sítě" },
  { href: "/profile/security", label: "Účet a bezpečnost" },
  { href: "/profile/personal", label: "O mně" },
] as const;
const INFO_LINKS = [
  { href: "/about", label: "O nás" },
  { href: "/help", label: "Nápověda" },
  { href: "/privacy-terms", label: "Soukromí & podmínky" },
] as const;
const APP_NAV_ITEMS: AppNavItem[] = [
  { href: "/", label: "Feed", iconPath: NAVIGATION_ICONS.feed },
  { href: "/inspirace", label: "Inspirace", iconPath: "/icons/nav/inspirace.svg" },
  { href: "/my-posts", label: "Moje posty", iconPath: NAVIGATION_ICONS.posts },
  { href: "/my-tips", label: "Moje tipy", iconPath: NAVIGATION_ICONS.tips },
  { href: "/network", label: "Moje síť", iconPath: NAVIGATION_ICONS.network },
  { href: "/stats", label: "Můj vývoj", iconPath: NAVIGATION_ICONS.stats },
  { href: "/messages", label: "Zprávy", iconPath: NAVIGATION_ICONS.messages, badgeKey: "messages" },
  { href: "/notifications", label: "Upozornění", iconPath: NAVIGATION_ICONS.notifications, badgeKey: "notifications", badgeTone: "rose" },
];

function canSeeAdminMenu(role: string | null | undefined) {
  return role === "admin" || role === "moderator";
}

const IDLE_LOGOUT_MS = 2 * 60 * 60 * 1000; // 2 hours
const IDLE_CHECK_EVERY_MS = 30_000;
const IDLE_EVENTS = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "pointerdown"] as const;
const IDLE_LAST_ACTIVE_KEY = "aw:lastActiveAt";

function BrandLogo({ pathname }: { pathname: string }) {
  return (
    <div className="min-w-0">
      <div className="flex items-center">
        <Link href="/" className="hidden items-center gap-2 transition hover:opacity-90 md:-ml-3 min-[1150px]:flex">
          {/* next/image redirects through an optimizer that is not available in the Cloudflare local Worker. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/aw-v4.svg" alt="AgeWinners logo" width={56} height={32} />
          <span className="text-[1.88rem] font-semibold text-slate-800">
            Age<span className="text-[#32CD32]">Winners</span>
          </span>
        </Link>

      </div>

      <nav className="ml-[90px] mt-[-6px] hidden flex-nowrap items-center gap-2 whitespace-nowrap text-[9.2px] italic leading-none text-slate-600 min-[1150px]:flex">
        {INFO_LINKS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={active ? "font-semibold text-slate-900" : "transition hover:text-slate-900"}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function isNavItemActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function isAuthEntryRoute(pathname: string) {
  return pathname === "/login" || pathname === "/login2" || pathname === "/register";
}

function isPublicStandaloneRoute(pathname: string) {
  return (
    isAuthEntryRoute(pathname) ||
    pathname === "/inspirace" || pathname === DEMO_PATH ||
    pathname === "/auth/callback" ||
    pathname === "/forgot-password" ||
    pathname === "/reset-password" ||
    pathname === "/privacy-terms"
  );
}

function isProfileSidebarRoute(pathname: string | null | undefined) {
  return Boolean(pathname?.startsWith("/profile") || pathname === "/notifications/settings");
}

function initialsFromName(name: string | null | undefined) {
  const n = (name ?? "").trim();
  if (!n) return "U";
  const parts = n.split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "U";
  const last = parts.length > 1 ? parts[parts.length - 1]?.[0] : "";
  return (first + last).toUpperCase();
}

function addCacheBust(url: string | null, bust: number) {
  if (!url) return null;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}v=${bust}`;
}

function HeaderAvatar({ avatarUrl, displayName }: { avatarUrl: string | null; displayName: string | null }) {
  const initials = initialsFromName(displayName);

  if (avatarUrl) {
    return <img src={avatarUrl} alt="Profil" className="h-[34px] w-[34px] rounded-full object-cover" referrerPolicy="no-referrer" />;
  }

  return <div className="flex h-[34px] w-[34px] items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">{initials}</div>;
}

function AppNavLink({ href, label, iconPath, badgeCount = 0, badgeTone = "emerald", pathname, onClick, compact = false }: AppNavLinkProps) {
  const isActive = isNavItemActive(pathname, href);
  const badgeClass = badgeTone === "rose" ? "bg-rose-600 text-white" : "bg-[#32CD32] text-white";
  const layoutClass = compact
    ? "aw-nav-tile"
    : "min-w-[64px] flex-col gap-1 rounded-xl px-1 xl:px-2 py-2 text-center text-sm";
  const iconClass = compact ? "size-7" : "h-[2.1em] w-[2.1em]";
  const badgePositionClass = compact ? "right-1 top-1" : "right-2 top-2";

  return (
    <Link
      onClick={onClick}
      aria-current={isActive ? "page" : undefined}
      className={`relative inline-flex items-center justify-center font-medium transition ${href==="/messages"&&!compact?"ml-4 xl:ml-12":""} ${layoutClass} ${
        isActive ? "bg-[#effdef] text-emerald-800 shadow-[0_10px_24px_rgba(50,205,50,0.14)]" : "text-slate-700 hover:bg-slate-100"
      }`}
      href={href}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={iconPath} alt="" className={`${iconClass} shrink-0`} />
      <span className="truncate leading-tight">{label}</span>
      {badgeCount > 0 ? (
        <span className={`absolute ${badgePositionClass} inline-flex min-w-[18px] items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-bold ${badgeClass}`}>
          {badgeCount > 99 ? "99+" : badgeCount}
        </span>
      ) : null}
    </Link>
  );
}

function ChevronDownIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" aria-hidden="true" className="h-3.5 w-3.5">
      <path
        fillRule="evenodd"
        d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.512a.75.75 0 0 1-1.08 0L5.21 8.27a.75.75 0 0 1 .02-1.06Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function forceClearSupabaseLocalSession() {
  try {
    if (typeof window === "undefined") return;

    for (const k of Object.keys(window.localStorage)) {
      if (k.startsWith("sb-") && k.includes("auth-token")) window.localStorage.removeItem(k);
    }
    for (const k of Object.keys(window.sessionStorage)) {
      if (k.startsWith("sb-") && k.includes("auth-token")) window.sessionStorage.removeItem(k);
    }
  } catch (e) {
    console.warn("forceClearSupabaseLocalSession failed", e);
  }
}

function safeReadLastActive(): number | null {
  try {
    const raw = window.localStorage.getItem(IDLE_LAST_ACTIVE_KEY);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function safeWriteLastActive(ts: number) {
  try {
    window.localStorage.setItem(IDLE_LAST_ACTIVE_KEY, String(ts));
  } catch {
    // ignore
  }
}

function safeClearLastActive() {
  try {
    window.localStorage.removeItem(IDLE_LAST_ACTIVE_KEY);
  } catch {
    // ignore
  }
}

function redirectToLogin(router: ReturnType<typeof useRouter>) {
  if (typeof window !== "undefined") {
    window.location.replace("/login");
    return;
  }

  router.replace("/login");
  router.refresh();
}

function isSameSession(current: Session | null, next: Session | null) {
  return current?.user?.id === next?.user?.id && current?.access_token === next?.access_token;
}

export default function AuthShell({ children }: AuthShellProps) {
  const router = useRouter();
  const pathname = usePathname();

  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [demoPersona, setDemoPersona] = useState<{id:string;name:string}|null>(null);

  const [logoutLoading, setLogoutLoading] = useState(false);

  const [loadingProfile, setLoadingProfile] = useState(false);
  const [profile, setProfile] = useState<SidebarProfile | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [avatarBust, setAvatarBust] = useState<number>(() => Date.now());

  const isLoggedIn = !!session?.user;
  const isDemoSession = isCloudflareBackend && isDemoEmail(session?.user?.email);

  const headerRef = useRef<HTMLElement | null>(null);
  const [topbarH, setTopbarH] = useState<number>(0);
  const recordedLoginSessionRef = useRef<string | null>(null);
  const pathnameRef = useRef(pathname);
  const authRevalidationRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    pathnameRef.current = pathname;
  }, [pathname]);

  const recordLoginSession = useCallback(async (activeSession: Session | null) => {
    const sessionId = String(activeSession?.access_token ?? "").split(".")[1] ?? "";
    if (!activeSession?.user || !sessionId || recordedLoginSessionRef.current === sessionId) return;

    recordedLoginSessionRef.current = sessionId;
    try {
      await recordCurrentLoginSession();
    } catch (error) {
      recordedLoginSessionRef.current = null;
      console.warn("AuthShell: login history write failed", error);
    }
  }, []);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height || 0);
      setTopbarH((prev) => (prev === h ? prev : h));
    };

    measure();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => measure());
      ro.observe(el);
    }

    window.addEventListener("resize", measure);

    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [authLoading, isLoggedIn]);

  const lastActiveRef = useRef<number>(Date.now());
  const idleTimerRef = useRef<number | null>(null);
  const idleLogoutInProgressRef = useRef<boolean>(false);

  const markActive = useCallback(() => {
    const now = Date.now();
    lastActiveRef.current = now;
    safeWriteLastActive(now);
  }, []);

  const getIdleForMs = useCallback(() => {
    const lastActive = Math.max(lastActiveRef.current, safeReadLastActive() ?? 0);
    lastActiveRef.current = lastActive;
    return Date.now() - lastActive;
  }, []);

  const isIdleExpired = useCallback(() => getIdleForMs() >= IDLE_LOGOUT_MS, [getIdleForMs]);

  const runIdleLogout = useCallback(async () => {
    if (idleLogoutInProgressRef.current) return;
    idleLogoutInProgressRef.current = true;

    try {
      if (isCloudflareBackend) {
        try {
          await signOutCloudflare();
        } catch (error) {
          console.warn("AuthShell idle Cloudflare sign-out rejected", error);
          return;
        }
      } else {
        try {
          const supabase = await getLegacySupabase();
          await supabase.auth.signOut({ scope: "local" });
        } catch (e) {
          console.warn("AuthShell idle signOut(local) rejected", e);
        }
        forceClearSupabaseLocalSession();
      }
      safeClearLastActive();

      setSession(null);
      setProfile(null);
      setLoadingProfile(false);

      redirectToLogin(router);
    } finally {
      idleLogoutInProgressRef.current = false;
    }
  }, [router]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      lastActiveRef.current = safeReadLastActive() ?? lastActiveRef.current;
    }

    function checkIdle() {
      if (isLoggedIn && isIdleExpired()) void runIdleLogout();
    }

    function onUserActivity(event: Event) {
      if (!event.isTrusted || !isLoggedIn || idleLogoutInProgressRef.current) return;
      if (isIdleExpired()) {
        void runIdleLogout();
        return;
      }
      markActive();
    }

    if (isLoggedIn && safeReadLastActive() === null) {
      safeWriteLastActive(lastActiveRef.current);
    }
    IDLE_EVENTS.forEach((event) => window.addEventListener(event, onUserActivity, { passive: true }));
    document.addEventListener("visibilitychange", checkIdle);
    window.addEventListener("pageshow", checkIdle);

    if (isLoggedIn) {
      const idleFor = getIdleForMs();
      if (idleFor >= IDLE_LOGOUT_MS) {
        void runIdleLogout();
      }
    }

    idleTimerRef.current = window.setInterval(async () => {
      if (!isLoggedIn) return;
      const idleFor = getIdleForMs();
      if (idleFor >= IDLE_LOGOUT_MS) await runIdleLogout();
    }, IDLE_CHECK_EVERY_MS) as unknown as number;

    return () => {
      IDLE_EVENTS.forEach((event) => window.removeEventListener(event, onUserActivity));
      document.removeEventListener("visibilitychange", checkIdle);
      window.removeEventListener("pageshow", checkIdle);
      if (idleTimerRef.current) window.clearInterval(idleTimerRef.current);
      idleTimerRef.current = null;
    };
  }, [getIdleForMs, isIdleExpired, isLoggedIn, markActive, runIdleLogout]);

  useEffect(() => {
    if (isLoggedIn) {
      const now = Date.now();
      lastActiveRef.current = now;
      safeWriteLastActive(now);
    }
  }, [isLoggedIn]);

  const refreshProfileForSession = useCallback(async (s: Session | null) => {
    if (!s?.user) {
      setProfile(null);
      setLoadingProfile(false);
      return;
    }

    setLoadingProfile(true);
    try {
      if (isCloudflareBackend) {
        const response = await fetch("/api/cloudflare/profile/me", { credentials: "include" });
        const data = await response.json().catch(() => null) as { profile?: Record<string, unknown> } | null;
        const p = data?.profile;
        if (!response.ok || !p) {
          setProfile(null);
          return;
        }
        setProfile({
          display_name: (p.displayName ?? null) as string | null,
          avatar_url: (p.avatarUrl ?? null) as string | null,
          bio: (p.bio ?? null) as string | null,
          super_user: Boolean(p.superUser),
          role: (p.role ?? "user") as string,
        });
        setAvatarBust(Date.now());
        return;
      }

      const res = await getMyProfile();
      if ((res as any)?.errorMessage) {
        console.warn("AuthShell: getMyProfile error", (res as any).errorMessage);
        setProfile(null);
        return;
      }

      const p: any = (res as any)?.data ?? res;
      if (!p) {
        console.warn("AuthShell: getMyProfile returned empty data");
        setProfile(null);
        return;
      }

      if ((p.accountStatus ?? p.account_status) === "suspended") {
        console.warn("AuthShell: suspended account, signing out");
        if (isCloudflareBackend) {
          await signOutCloudflare().catch(() => undefined);
        } else {
          try {
            const supabase = await getLegacySupabase();
            await supabase.auth.signOut({ scope: "local" });
          } catch (e) {
            console.warn("AuthShell suspended signOut(local) rejected", e);
          }
          forceClearSupabaseLocalSession();
        }
        safeClearLastActive();
        setSession(null);
        setProfile(null);
        setLoadingProfile(false);
        redirectToLogin(router);
        return;
      }

      setProfile({
        display_name: p.displayName ?? p.display_name ?? null,
        avatar_url: p.avatarUrl ?? p.avatar_url ?? null,
        bio: p.bio ?? null,
        super_user: (p.superUser ?? p.super_user ?? null) as any,
        role: (p.role ?? null) as string | null,
      });

      setAvatarBust(Date.now());
    } catch (e) {
      console.warn("AuthShell: getMyProfile failed", e);
      setProfile(null);
    } finally {
      setLoadingProfile(false);
    }
  }, [router]);

  const refreshUnreadNotifications = useCallback(async (activeUserId?: string | null) => {
    if (!activeUserId) {
      setUnreadNotifications(0);
      return;
    }

    try {
      const count = await getMyUnreadNotificationCount();
      // Cloudflare has a dedicated notification endpoint. The legacy admin
      // alert aggregate remains a separate migration item, but ordinary
      // notification badges must still reflect the signed-in account.
      if (isCloudflareBackend) {
        setUnreadNotifications(count);
        return;
      }
      if (profile?.role === "admin") {
        const adminAlerts = await getMyAdminAlerts();
        const extra =
          adminAlerts.counts.adminSupportUnread +
          adminAlerts.counts.moderatorOutreachUnread +
          adminAlerts.counts.imageReportsOpen +
          adminAlerts.counts.messageReportsOpen;
        setUnreadNotifications(count + extra);
        return;
      }
      if (profile?.role === "moderator") {
        const adminAlerts = await getMyAdminAlerts();
        const extra =
          adminAlerts.counts.moderatorOutreachUnread +
          adminAlerts.counts.imageReportsOpen +
          adminAlerts.counts.messageReportsOpen;
        setUnreadNotifications(count + extra);
        return;
      }
      setUnreadNotifications(count);
    } catch (e) {
      console.warn("AuthShell: unread notifications load failed", e);
    }
  }, [profile?.role]);

  const refreshUnreadMessages = useCallback(async (activeUserId?: string | null) => {
    if (!activeUserId) {
      setUnreadMessages(0);
      return;
    }

    try {
      const count = await getMyUnreadMessageCount();
      setUnreadMessages(count);
    } catch (e) {
      console.warn("AuthShell: unread messages load failed", e);
    }
  }, []);

  useEffect(() => {
    let mounted = true;

    if (isCloudflareBackend) {
      const loadCloudflareSession = async () => {
        const cloudflareSession = await getCloudflareBrowserSession();
        if (!mounted) return;
        setDemoBrowserSession(isDemoEmail(cloudflareSession?.user.email));
        if (cloudflareSession && isDemoEmail(cloudflareSession.user.email)) {
          const result = await fetch("/api/cloudflare/demo?selection=1",{cache:"no-store"})
            .then(response=>response.ok?response.json():null).catch(()=>null) as {persona?:{id:string;name:string}|null}|null;
          if (!mounted) return;
          const persona=result?.persona??null;
          setDemoPersona(persona);
          const viewSession = (persona
            ? {...cloudflareSession,user:{...cloudflareSession.user,id:persona.id}}
            : cloudflareSession) as Session;
          setSession(viewSession);
          setAuthLoading(false);
          if (persona) await refreshProfileForSession(viewSession);
          else { setProfile(null); setLoadingProfile(false); }
          return;
        }
        setDemoPersona(null);
        setSession((cloudflareSession as Session | null) ?? null);
        setAuthLoading(false);
        if (!cloudflareSession) {
          setProfile(null);
          setUnreadNotifications(0);
          setUnreadMessages(0);
          return;
        }

        await refreshProfileForSession(cloudflareSession as Session);
      };
      void loadCloudflareSession();
      const revalidateCloudflare = () => void loadCloudflareSession();
      const onCloudflareAuthChanged = () => {
        markActive();
        revalidateCloudflare();
      };
      window.addEventListener("focus", revalidateCloudflare);
      document.addEventListener("visibilitychange", revalidateCloudflare);
      window.addEventListener(CLOUDFLARE_AUTH_CHANGED_EVENT, onCloudflareAuthChanged);
      return () => {
        mounted = false;
        window.removeEventListener("focus", revalidateCloudflare);
        document.removeEventListener("visibilitychange", revalidateCloudflare);
        window.removeEventListener(CLOUDFLARE_AUTH_CHANGED_EVENT, onCloudflareAuthChanged);
      };
    }

    const initialLoad = async () => {
      try {
        const supabase = await getLegacySupabase();
        const { data, error } = await supabase.auth.getSession();
        if (!mounted) return;
        if (error) console.warn("AuthShell: getSession error", error.message);

        const initialSession = data.session ?? null;

        if (initialSession) {
          const { data: userData, error: userErr } = await supabase.auth.getUser();

          if (!mounted) return;

          if (userErr || !userData?.user) {
            console.warn("AuthShell: initial session invalid on server, clearing local auth state");

            forceClearSupabaseLocalSession();
            safeClearLastActive();

            setSession(null);
            setProfile(null);
            setLoadingProfile(false);
            setAuthLoading(false);

            const currentPathname = pathnameRef.current;
            if (currentPathname && !isPublicStandaloneRoute(currentPathname)) {
              router.replace("/login");
            }
            return;
          }
        }

        setSession(initialSession);
        setAuthLoading(false);

        if (initialSession) {
          if (isIdleExpired()) {
            await runIdleLogout();
            return;
          }

          lastActiveRef.current = safeReadLastActive() ?? lastActiveRef.current;
          void recordLoginSession(initialSession);
          refreshProfileForSession(initialSession);
        } else {
          setUnreadNotifications(0);
          setUnreadMessages(0);
        }
      } catch (err) {
        if (!mounted) return;
        console.warn("AuthShell: getSession exception", err);
        setSession(null);
        setProfile(null);
        setLoadingProfile(false);
        setAuthLoading(false);
      }
    };

    const revalidate = () => {
      if (authRevalidationRef.current) return authRevalidationRef.current;

      const request = (async () => {
        try {
          const supabase = await getLegacySupabase();
          const { data, error } = await supabase.auth.getSession();
          if (!mounted) return;
          if (error) console.warn("AuthShell: revalidate getSession error", error.message);

          const nextSession = data.session ?? null;
          setSession((current) => (isSameSession(current, nextSession) ? current : nextSession));

          if (nextSession) {
            if (isIdleExpired()) await runIdleLogout();
            return;
          }

          const currentPathname = pathnameRef.current;
          if (currentPathname && !isPublicStandaloneRoute(currentPathname)) {
            setProfile(null);
            setLoadingProfile(false);
            router.replace("/login");
          }
        } catch (e) {
          if (mounted) console.warn("AuthShell: revalidate exception", e);
        }
      })();

      authRevalidationRef.current = request;
      void request.finally(() => {
        if (authRevalidationRef.current === request) authRevalidationRef.current = null;
      });
      return request;
    };

    initialLoad();

    let unsubscribeLegacyAuth: () => void = () => undefined;
    void getLegacySupabase().then((supabase) => {
      if (!mounted) return;
      const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      const nextSession = newSession ?? null;
      setSession((current) => (isSameSession(current, nextSession) ? current : nextSession));

      // Auth events are broadcast across tabs. TOKEN_REFRESHED must not reload every open page.
      if (event === "SIGNED_IN" && newSession) {
        markActive();
        void recordLoginSession(newSession);
        setTimeout(() => refreshProfileForSession(newSession), 0);
      }

      if (event === "USER_UPDATED" && newSession) {
        setTimeout(() => refreshProfileForSession(newSession), 0);
      }

      if (event === "SIGNED_OUT") {
        recordedLoginSessionRef.current = null;
        setProfile(null);
        setLoadingProfile(false);
        safeClearLastActive();
        setUnreadNotifications(0);
        setUnreadMessages(0);
      }
      });
      unsubscribeLegacyAuth = () => sub.subscription.unsubscribe();
    }).catch((error) => console.warn("AuthShell: legacy auth subscription failed", error));

    const onFocus = () => {
      void revalidate();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void revalidate();
      }
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      mounted = false;
      unsubscribeLegacyAuth();
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [router, refreshProfileForSession, markActive, isIdleExpired, runIdleLogout, recordLoginSession]);

  const activeUserId = isDemoSession ? null : session?.user?.id ?? null;

  useEffect(() => {
    if (authLoading) return;
    if (!activeUserId) {
      setUnreadNotifications(0);
      return;
    }

    void refreshUnreadNotifications(activeUserId);
  }, [authLoading, activeUserId, refreshUnreadNotifications]);

  useEffect(() => {
    if (authLoading) return;
    if (!activeUserId) {
      setUnreadMessages(0);
      return;
    }

    void refreshUnreadMessages(activeUserId);
  }, [authLoading, activeUserId, refreshUnreadMessages]);

  useEffect(() => {
    if (authLoading) return;
    if (isLoggedIn) return;

    const p = pathname || "/";
    if (!isPublicStandaloneRoute(p)) router.replace("/login");
  }, [authLoading, isLoggedIn, pathname, router]);

  useEffect(() => {
    if (authLoading) return;
    if (!isLoggedIn) return;

    const p = pathname || "/";
    if (isDemoSession) {
      if (!demoPersona && p !== DEMO_PATH) router.replace(DEMO_PATH);
      return;
    }
    if(p==="/"||isAuthEntryRoute(p)){
 try{const [id,at]=JSON.parse(sessionStorage.getItem("aw.story")||localStorage.getItem("aw.story")||"[]")
 if(/^[a-f0-9-]{36}$/.test(id)&&Date.now()-at<3600000){sessionStorage.removeItem("aw.story");localStorage.removeItem("aw.story");router.replace("/inspirace?id="+id);return}
 }catch{}
 }
 if (isAuthEntryRoute(p)) {
      router.replace("/");
    }
  }, [authLoading, demoPersona, isDemoSession, isLoggedIn, pathname, router]);

  useEffect(() => {
    const handler = () => refreshProfileForSession(session);
    window.addEventListener("aw-profile-updated", handler);
    return () => window.removeEventListener("aw-profile-updated", handler);
  }, [refreshProfileForSession, session]);

  useEffect(() => {
    const handler = () => {
      void refreshUnreadNotifications(activeUserId);
    };
    window.addEventListener("aw-notifications-changed", handler);
    return () => window.removeEventListener("aw-notifications-changed", handler);
  }, [refreshUnreadNotifications, activeUserId]);

  useEffect(() => {
    if (authLoading || !activeUserId) return;

    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void refreshUnreadNotifications(activeUserId);
    }, 60_000);

    return () => {
      window.clearInterval(timer);
    };
  }, [authLoading, activeUserId, refreshUnreadNotifications]);

  useEffect(() => {
    const handler = () => {
      void refreshUnreadMessages(activeUserId);
    };
    window.addEventListener("aw-messages-changed", handler);
    return () => window.removeEventListener("aw-messages-changed", handler);
  }, [refreshUnreadMessages, activeUserId]);

  useEffect(() => {
    setProfileMenuOpen(false);
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const desktop = window.matchMedia("(min-width: 1150px)");
    const close = () => setMobileNavOpen(false);
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      close();
      headerRef.current?.querySelector<HTMLButtonElement>("[aria-controls='aw-mobile-nav']")?.focus({ preventScroll: true });
    }
    desktop.addEventListener("change", close);
    document.addEventListener("keydown", onKey);
    return () => {
      desktop.removeEventListener("change", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [mobileNavOpen]);

  const counts=useArticleCounts(pathname || "/", activeUserId);
  const showSidebarOnMobile =
    pathname === "/messages" || pathname === "/network" || pathname === "/stats" || isProfileSidebarRoute(pathname);
  const isAdminRoute = Boolean(pathname?.startsWith("/admin"));

  async function handleLogout() {
    setLogoutLoading(true);

    try {
      if (isCloudflareBackend) {
        await signOutCloudflare().catch(() => undefined);
        safeClearLastActive();
        setSession(null);
        setProfile(null);
        redirectToLogin(router);
        return;
      }
      try {
        const supabase = await getLegacySupabase();
        await supabase.auth.signOut({ scope: "local" });
      } catch (e) {
        console.warn("AuthShell: signOut(local) rejected", e);
      }
      forceClearSupabaseLocalSession();
      safeClearLastActive();

      setSession(null);
      setProfile(null);

      redirectToLogin(router);
    } finally {
      setLogoutLoading(false);
    }
  }

  if (authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="h-6 w-48 animate-pulse rounded bg-slate-100" />
        <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-100" />
      </div>
    );
  }

  if (!isLoggedIn) {
    if (!isPublicStandaloneRoute(pathname || "/")) {
      return (
        <AwDialogProvider>
          <AuthProvider session={null}>
            <div className="mx-auto max-w-6xl px-4 py-10">
              <div className="h-6 w-48 animate-pulse rounded bg-slate-100" />
              <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-100" />
            </div>
          </AuthProvider>
        </AwDialogProvider>
      );
    }

    return (
      <AwDialogProvider>
        <AuthProvider session={null}>{children}</AuthProvider>
      </AwDialogProvider>
    );
  }

  if ((isDemoSession && !demoPersona && pathname !== DEMO_PATH) || isAuthEntryRoute(pathname || "/")) {
    return (
      <AwDialogProvider>
        <AuthProvider session={session}>
        <div className="mx-auto max-w-6xl px-4 py-10">
          <div className="h-6 w-48 animate-pulse rounded bg-slate-100" />
          <div className="mt-4 h-24 animate-pulse rounded-xl bg-slate-100" />
        </div>
        </AuthProvider>
      </AwDialogProvider>
    );
  }

  if (pathname !== "/inspirace" && isPublicStandaloneRoute(pathname || "/")) {
    return (
      <AwDialogProvider>
        <AuthProvider session={session}>{children}</AuthProvider>
      </AwDialogProvider>
    );
  }

  const avatarUrlBusted = addCacheBust(profile?.avatar_url ?? null, avatarBust);
  const profileForSidebar: SidebarProfile | null = profile ? { ...profile, avatar_url: avatarUrlBusted } : null;
  const isPrivilegedViewer = Boolean(profile?.super_user) || profile?.role === "moderator" || profile?.role === "admin";
  const profileMenuLinks = canSeeAdminMenu(profile?.role ?? null)
    ? [...PROFILE_DROPDOWN_LINKS, { href: "/admin", label: "Administrace" as const }]
    : PROFILE_DROPDOWN_LINKS;
  const navItemsWithCounts = APP_NAV_ITEMS.map((item) => ({
    ...item,
    badgeCount: item.badgeKey === "messages" ? unreadMessages : item.badgeKey === "notifications" ? unreadNotifications : item.href==="/network"?counts.network:item.href==="/my-tips"?counts.tips:0,
  }));

  return (
    <AwDialogProvider>
      <AuthProvider session={session} isPrivilegedViewer={!isDemoSession && isPrivilegedViewer} isDemoSession={isDemoSession}>
        <div className="min-h-screen bg-slate-50" style={{
          "--aw-topbar-h": `${topbarH}px`,
        } as React.CSSProperties}>
        <header ref={headerRef as any} className="aw-theme-header sticky top-0 z-[100] bg-white/90 backdrop-blur">
          {isDemoSession && demoPersona && (
            <div className="border-b border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
              <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
                <span><strong>DEMO</strong> · Prohlížíš jako {demoPersona.name} · Pouze pro čtení</span>
                <div className="flex items-center gap-3">
                  <details className="relative">
                    <summary className="cursor-pointer font-semibold">O DEMU</summary>
                    <p className="absolute right-0 top-full z-10 mt-2 w-60 rounded-xl border bg-white p-3 shadow-lg">Vidíš AgeWinners z pohledu vybraného AI účtu. Tvoje prohlížení ani zkušební tipy se k účtu neukládají.</p>
                  </details>
                  <Link className="font-semibold underline underline-offset-4" href={DEMO_PATH}>Změnit AI účet</Link>
                </div>
              </div>
            </div>
          )}
          {/* Offset the theme switcher's 56px gutter to match the feed's 260px / 300px rails. */}
          <div className="aw-nav-row mx-auto flex max-w-[1440px] items-center justify-between min-[1150px]:grid min-[1150px]:grid-cols-[1fr_auto_1fr] min-[1150px]:gap-4 min-[1150px]:px-4 min-[1150px]:py-3 xl:pl-8">
            <div className="hidden min-[1150px]:block"><BrandLogo pathname={pathname || "/"} /></div>
            <button
              type="button"
              className="aw-nav-action min-[1150px]:hidden"
              aria-expanded={mobileNavOpen}
              aria-controls="aw-mobile-nav"
              aria-label={mobileNavOpen ? "Zavřít hlavní menu" : "Otevřít hlavní menu"}
              onClick={() => {
                setProfileMenuOpen(false);
                setMobileNavOpen(open => !open);
              }}
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d={mobileNavOpen ? "M5 5l14 14M19 5 5 19" : "M3 5h18M3 12h18M3 19h18"} />
              </svg>
              {!mobileNavOpen && navItemsWithCounts.some(item => !item.badgeKey && item.badgeCount > 0) && (
                <span className="absolute right-1 top-1 size-2.5 rounded-full border-2 border-white bg-[#159638]" />
              )}
            </button>
            <Link href="/" onClick={() => { setMobileNavOpen(false); setProfileMenuOpen(false); }}
              className="aw-mobile-brand mr-auto flex items-center gap-1 font-bold tracking-tight min-[1150px]:hidden" aria-label="AgeWinners – Feed">
              <img src="/aw-v4.svg" alt="" width={37} height={21} />
              <span>Age<span className="text-[#23b938]">Winners</span></span>
            </Link>
            <nav className="flex items-center min-[1150px]:hidden" aria-label="Komunikace">
              {navItemsWithCounts.filter(item => item.badgeKey).map(item => (
                <Link className="aw-nav-action" key={item.href} href={item.href}
                  onClick={() => { setMobileNavOpen(false); setProfileMenuOpen(false); }}
                  aria-label={item.badgeCount ? item.label + " (" + item.badgeCount + ")" : item.label}>
                  <img alt="" src={item.iconPath} className="size-6" />
                  {item.badgeCount > 0 && (
                    <span className="absolute right-0 top-0 rounded-full bg-[#159638] px-1 text-[11px] font-bold text-white">
                      {item.badgeCount > 99 ? "99+" : item.badgeCount}
                    </span>
                  )}
                </Link>
              ))}
            </nav>
            <div className="relative min-[1150px]:hidden">
              <button
                type="button"
                onClick={() => { setMobileNavOpen(false); setProfileMenuOpen(open => !open); }}
                className="aw-nav-action"
                aria-label="Můj profil"
                title={profile?.display_name || "Můj profil"}
                aria-expanded={profileMenuOpen}
              >
                <HeaderAvatar avatarUrl={avatarUrlBusted} displayName={profile?.display_name ?? null} />
              </button>

              {profileMenuOpen ? (
                <div className="absolute right-0 top-full z-50 mt-2 min-w-[220px] rounded-2xl bg-white p-2 shadow-xl">
                  {profileMenuLinks.map((item) => {
                    const active = pathname === item.href;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setProfileMenuOpen(false)}
                        className={`block rounded-xl px-3 py-2 text-sm font-semibold transition ${
                          active ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        {item.label}
                      </Link>
                    );
                  })}
                  <div className="my-2 border-t border-slate-100" />
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      void handleLogout();
                    }}
                    disabled={logoutLoading}
                    className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {logoutLoading ? "Odhlašuji…" : "Odhlásit"}
                  </button>
                </div>
              ) : null}
            </div>

            <nav className="hidden items-center gap-2 min-[1150px]:flex" aria-label="Hlavní navigace">
                {navItemsWithCounts.filter(item => !item.badgeKey).map((item) => (
                  <AppNavLink
                    key={item.href}
                    href={item.href}
                    label={item.label}
                    iconPath={item.iconPath}
                    badgeCount={item.badgeCount}
                    badgeTone={item.badgeTone}
                    pathname={pathname || "/"}
                  />
                ))}
              </nav>

            <div className="aw-account-actions hidden items-center justify-self-end gap-1 min-[1150px]:flex">
              <nav className="flex items-center gap-2" aria-label="Komunikace">
                {navItemsWithCounts.filter(item => item.badgeKey).map(item => (
                  <AppNavLink key={item.href} {...item} pathname={pathname || "/"} />
                ))}
              </nav>
              <div className="relative ml-1">
                <button
                  type="button"
                  onClick={() => setProfileMenuOpen((v) => !v)}
                  className="inline-flex min-w-[92px] flex-col items-center justify-center gap-1 rounded-xl px-3 py-2 text-center hover:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-300"
                  aria-label="Můj profil"
                  title="Můj profil"
                  aria-expanded={profileMenuOpen}
                >
                  <HeaderAvatar avatarUrl={avatarUrlBusted} displayName={profile?.display_name ?? null} />
                  <span className="inline-flex items-center gap-1 text-xs font-medium leading-tight text-slate-700">
                    Můj profil
                    <ChevronDownIcon />
                  </span>
                </button>

                {profileMenuOpen ? (
                  <div className="absolute right-0 top-full z-50 mt-2 min-w-[220px] rounded-2xl bg-white p-2 shadow-xl">
                    {profileMenuLinks.map((item) => {
                      const active = pathname === item.href;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setProfileMenuOpen(false)}
                          className={`block rounded-xl px-3 py-2 text-sm font-semibold transition ${
                            active ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          {item.label}
                        </Link>
                      );
                    })}
                    <div className="my-2 border-t border-slate-100" />
                    <button
                      type="button"
                      onClick={() => {
                        setProfileMenuOpen(false);
                        void handleLogout();
                      }}
                      disabled={logoutLoading}
                      className="block w-full rounded-xl px-3 py-2 text-left text-sm font-semibold text-rose-700 transition hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {logoutLoading ? "Odhlašuji…" : "Odhlásit"}
                    </button>
                  </div>
                ) : null}
              </div>
              <ThemeToggle />
            </div>
          </div>

          <div className="aw-nav-panel min-[1150px]:hidden" id="aw-mobile-nav" inert={!mobileNavOpen}>
            <div className="min-h-0 overflow-hidden">
              <nav aria-label="Hlavní navigace" className="aw-nav-content mx-auto max-w-lg px-4 py-2">
                <div className="grid grid-cols-3 gap-1.5">
                  {navItemsWithCounts.filter(item => !item.badgeKey).map(item => (
                    <AppNavLink key={item.href} {...item} pathname={pathname || "/"} compact onClick={() => setMobileNavOpen(false)} />
                  ))}
                </div>
                <div className="mt-2 flex items-center justify-between border-t border-slate-200 py-1 text-sm font-semibold">
                  <Link href="/help" onClick={() => setMobileNavOpen(false)} className="inline-flex min-h-11 items-center gap-1">
                    <img src="/icons/action/help.svg" alt="" className="size-5" /> Nápověda
                  </Link>
                  <ThemeToggle inline />
                </div>
                <div className="flex justify-between border-t border-slate-200 text-[13px] text-slate-600">
                  {INFO_LINKS.filter(item => item.href !== "/help").map(item => (
                    <Link key={item.href} href={item.href} className="inline-flex min-h-11 items-center" onClick={() => setMobileNavOpen(false)}>
                      {item.label}
                    </Link>
                  ))}
                </div>
              </nav>
            </div>
          </div>
        </header>

        <div className={`mx-auto grid grid-cols-1 gap-6 px-4 py-3 sm:py-6 ${isAdminRoute ? "max-w-[1600px]" : (pathname==="/"||pathname==="/inspirace")?"max-w-[1440px] md:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_300px]":"max-w-6xl md:grid-cols-[260px_minmax(0,1fr)]"}`}>
          {!isAdminRoute ? (
            <aside className={`${showSidebarOnMobile ? "block" : "hidden"} aw-sidebar-scroll space-y-4 overflow-x-hidden md:sticky md:block md:top-24 md:h-[calc(100vh-160px)] md:overflow-auto`}>
              <LeftSidebar
                loadingProfile={loadingProfile}
                profile={profileForSidebar}
              />
            </aside>
          ) : null}

          <main className="min-w-0">{children}</main>
          {(pathname === "/" || pathname === "/inspirace") && (
            <aside className="hidden xl:block">
              <div className="sticky top-28 rounded-2xl bg-white p-5 text-slate-800">
                <h2 className="font-bold">Objevuj AgeWinners</h2>
                <nav aria-label="Objevuj AgeWinners" className="mt-4 grid gap-2 text-emerald-700">
                  <Link href="/" aria-current={pathname === "/" ? "page" : undefined} className="hover:underline">
                    Vyzkoušej si tipování →
                  </Link>
                  <Link href="/inspirace" aria-current={pathname === "/inspirace" ? "page" : undefined} className="hover:underline">
                    Přečti si příběhy členů →
                  </Link>
                </nav>
                <div data-ad-slot="sidebar" className="empty:hidden" />
              </div>
            </aside>
          )}
        </div>
        </div>
      </AuthProvider>
    </AwDialogProvider>
  );
}


