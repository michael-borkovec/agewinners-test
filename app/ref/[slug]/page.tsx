/**
 * File purpose
 * - Short public referral route.
 * Main responsibilities
 * - Convert /ref/{slug} into the registration page referral parameter.
 * Related APIs, components, or modules
 * - app/register/page.tsx
 * - lib/api/referrals.ts
 */

import { redirect } from "next/navigation";

import { slugOf, sourceOf } from "@/lib/social/sources";
export default async function ReferralRedirectPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug?: string }>;
  searchParams: Promise<{ src?: string }>;
}) {
  const slug = slugOf((await params).slug);
  const src = sourceOf((await searchParams)?.src);
  redirect(slug ? `/register?ref=${slug}&src=${src}` : "/register");
}
