/** Preserve the complete invitation until sign-up. Count only a visible landing once per tab and variant. */
"use client";
import { useEffect, useState } from "react";
import { slugOf, sourceOf } from "@/lib/social/sources";
import { isCloudflareBackend } from "@/lib/cloudflare/client-auth";
export function useReferralLanding(
  raw: string | null | undefined,
  origin: string | null | undefined,
) {
  const referralSlugFromUrl = slugOf(raw),
    source = sourceOf(origin);
  const [referralSlug, setReferralSlug] = useState(referralSlugFromUrl);
  const [referralSource, setSource] = useState(source);
  useEffect(() => {
    let slug = referralSlugFromUrl,
      src = source;
    try {
      if (slug) {
        localStorage.setItem("aw_referral_slug", slug);
        localStorage.setItem("aw_referral_source", src);
      } else {
        slug = slugOf(localStorage.getItem("aw_referral_slug"));
        src = sourceOf(localStorage.getItem("aw_referral_source"));
      }
    } catch {
      /* Registration also works with storage disabled. */
    }
    setReferralSlug(slug);
    setSource(src);
    if (!isCloudflareBackend || !referralSlugFromUrl) return;
    let counted = false;
    function record() {
      if (counted || document.visibilityState !== "visible") return;
      counted = true;
      const key = "aw-open:" + slug + ":" + src;
      try {
        if (sessionStorage.getItem(key)) return;
        sessionStorage.setItem(key, "1");
      } catch {}
      void fetch("/api/cloudflare/invite-open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, source: src }),
        keepalive: true,
      }).catch(() => {});
    }
    record();
    document.addEventListener("visibilitychange", record);
    return () => document.removeEventListener("visibilitychange", record);
  }, [referralSlugFromUrl, source]);

  return { referralSlug, referralSource };
}
export function clearReferralLanding() {
  try {
    localStorage.removeItem("aw_referral_slug");
    localStorage.removeItem("aw_referral_source");
  } catch {
    /* Storage is optional. */
  }
}
