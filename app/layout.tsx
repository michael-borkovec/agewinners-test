// app/layout.tsx
// Purpose: Root layout of the app. Wraps all pages in AuthShell and defines global HTML/body styling.

import type { Metadata } from "next";
import "./globals.css";
import { chunkRecovery } from "@/lib/chunk-recovery";

import AuthShell from "@/components/AuthShell";
import ThemeToggle from "@/components/ThemeToggle";
import AnalyticsConsent from "@/components/AnalyticsConsent";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "AgeWinners",
  description: "Uplifting community focused on wellbeing and positive living.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="cs" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: chunkRecovery }} />
        <link rel="icon" type="image/svg+xml" sizes="any" href="/aw-tab-v4.svg" />
        <link rel="apple-touch-icon" href="/aw-touch-v4.png" />
        <script dangerouslySetInnerHTML={{ __html: `try{const theme=localStorage.getItem('aw-theme');if(theme==='light'||theme==='dark')document.documentElement.dataset.awTheme=theme}catch{}` }} />
      </head>
      {/* 
        MVP fix: overflow-x-hidden prevents any accidental horizontal scroll caused by layout overflow
        (common reasons: 100vw/w-screen, negative margins, wide flex children, etc.)
      */}
      <body className="w-full overflow-x-hidden" style={{
        "--aw-menu-shadow-filter": "url(#aw-icon-shadow-lift)",
      } as React.CSSProperties}>
        <svg width="0" height="0" className="absolute" aria-hidden="true">
          <defs>
            <filter id="aw-icon-shadow-lift" colorInterpolationFilters="sRGB">
              <feColorMatrix in="SourceGraphic" type="luminanceToAlpha" result="luminance" />
              <feComponentTransfer in="luminance" result="shadows">
                <feFuncA type="linear" slope="-2.4" intercept=".5" />
              </feComponentTransfer>
              <feFlood floodColor="#a3aaa6" result="tint" />
              <feComposite in="tint" in2="shadows" operator="in" result="lift" />
              <feComposite in="lift" in2="SourceGraphic" operator="atop" />
            </filter>
          </defs>
        </svg>
        <AuthShell>{children}</AuthShell>
        <ThemeToggle />
        <Suspense fallback={null}><AnalyticsConsent /></Suspense>
      </body>
    </html>
  );
}
