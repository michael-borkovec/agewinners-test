/**
 * Local D1 referral codes, activation and bonus summary for the current user.
 * The referral owner is always derived from the Better Auth session.
 */
import { summarize, sourceOf } from "@/lib/social/sources";
import { env } from "cloudflare:workers";
import {
  CloudflareAuthUnavailableError,
  getCloudflareReadSession,
  getCloudflareSession,
} from "@/lib/cloudflare/runtime-auth";

import { isDemoEmail } from "@/lib/demo-account";
export const runtime = "edge";
const fail = (error: string, status: number) =>
  Response.json({ error }, { status });
const alphabet = "abcdefghijklmnopqrstuvwxyz";
const slug = () =>
  Array.from(
    { length: 10 },
    () => alphabet[Math.floor(Math.random() * alphabet.length)],
  ).join("");
async function active(userId: string) {
  return env.DB.prepare(
    "SELECT 1 FROM user_profiles WHERE user_id=? AND account_status='active' LIMIT 1",
  )
    .bind(userId)
    .first();
}
async function ensureCode(userId: string) {
  const existing = await env.DB.prepare(
    "SELECT slug FROM referral_codes WHERE user_id=?",
  )
    .bind(userId)
    .first<{ slug: string }>();
  if (existing?.slug) return existing.slug;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = slug();
    try {
      await env.DB.prepare(
        "INSERT INTO referral_codes (user_id,slug) VALUES (?,?)",
      )
        .bind(userId, candidate)
        .run();
      return candidate;
    } catch {
      // Another tab may already have created a code for this member.
      const saved = await env.DB.prepare(
        "SELECT slug FROM referral_codes WHERE user_id=?",
      )
        .bind(userId)
        .first<string>("slug");
      if (saved) return saved;
    }
  }
  throw new Error("Pozvánkový kód se nepodařilo vytvořit.");
}
async function activate() {
  await env.DB.prepare(
    "UPDATE referrals SET activated_at=CURRENT_TIMESTAMP,bonus_expires_at=datetime('now','+30 days') WHERE activated_at IS NULL AND (SELECT COUNT(*) FROM images WHERE uploader_user_id=referrals.referred_user_id)>=1 AND (SELECT COUNT(*) FROM age_guesses WHERE guesser_user_id=referrals.referred_user_id)>=10",
  ).run();
}

export async function GET(request: Request) {
  try {
    const session = await getCloudflareReadSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const me = session.user.id;
    if (!(await active(me))) return fail("Účet není aktivní.", 403);
    const demo = isDemoEmail(session.user.email);
    const referralSlug = demo
      ? ((
          await env.DB.prepare(
            "SELECT slug FROM referral_codes WHERE user_id=?",
          )
            .bind(me)
            .first<{ slug: string }>()
        )?.slug ?? null)
      : await ensureCode(me);
    if (!demo) await activate();
    const rows = await env.DB.prepare(
      "SELECT r.invite_source,r.referral_slug,r.referred_user_id,p.display_name,p.avatar_url,r.registered_at,r.activated_at,r.bonus_expires_at,COALESCE((SELECT h.power_score FROM aw_score_snapshots h WHERE h.user_id=r.referred_user_id ORDER BY h.snapshot_date DESC,h.priority DESC LIMIT 1),0) referred_power_score FROM referrals r LEFT JOIN user_profiles p ON p.user_id=r.referred_user_id WHERE r.referrer_user_id=? ORDER BY CASE WHEN r.activated_at IS NOT NULL AND r.bonus_expires_at>CURRENT_TIMESTAMP THEN 0 WHEN r.activated_at IS NULL THEN 1 ELSE 2 END, r.registered_at DESC",
    )
      .bind(me)
      .all<Record<string, unknown>>();
    const now = Date.now();
    const mapped = rows.results.map((row) => {
      const expires = String(row.bonus_expires_at ?? "");
      const active = Boolean(row.activated_at) && Date.parse(expires) > now;
      const power = Number(row.referred_power_score ?? 0) || 0;
      return {
        referralSlug: String(row.referral_slug ?? referralSlug),
        referredUserId: row.referred_user_id ?? null,
        displayName: row.display_name ?? null,
        avatarUrl: row.avatar_url ?? null,
        registeredAt: row.registered_at ?? null,
        activatedAt: row.activated_at ?? null,
        bonusExpiresAt: row.bonus_expires_at ?? null,
        status: active ? "active" : row.activated_at ? "expired" : "pending",
        referredPowerScore: power,
        bonusScore: active ? Math.max(0, power) * 0.1 : 0,
        daysRemaining: active
          ? Math.max(0, Math.ceil((Date.parse(expires) - now) / 86400000))
          : 0,
      };
    });
    const opens = await env.DB.prepare(
      "SELECT source,opens FROM referral_opens WHERE user_id=?",
    )
      .bind(me)
      .all<{ source: string; opens: number }>();
    return Response.json({
      sources: summarize(opens.results, rows.results),
      slug: referralSlug,
      rows: mapped,
      activeBonusScore: Number(
        (await env.DB.prepare("SELECT b_score FROM aw_power WHERE user_id=?")
          .bind(me)
          .first("b_score")) ?? 0,
      ),
    });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError)
      return fail(cause.message, 503);
    console.error(
      JSON.stringify({
        message: "cloudflare_referrals_failed",
        error: cause instanceof Error ? cause.message : "Unknown",
      }),
    );
    return fail("Pozvánky se nepodařilo načíst.", 500);
  }
}

export async function POST(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return fail("Přihlášení je vyžadováno.", 401);
    const me = session.user.id;
    if (!(await active(me))) return fail("Účet není aktivní.", 403);
    const body = (await request.json().catch(() => null)) as {
      action?: unknown;
      slug?: unknown;
      source?: unknown;
    } | null;
    const referralSlug =
      typeof body?.slug === "string" ? body.slug.trim().toLowerCase() : "";
    if (body?.action !== "claim" || !/^[a-z]{6,10}$/.test(referralSlug))
      return fail("Pozvánkový kód není platný.", 400);
    const alreadyUsed = await env.DB.prepare(
      "SELECT 1 FROM referrals WHERE referred_user_id=? LIMIT 1",
    )
      .bind(me)
      .first();
    if (alreadyUsed) return Response.json({ ok: true, claimed: false });
    const code = await env.DB.prepare(
      "SELECT c.user_id FROM referral_codes c JOIN user_profiles p ON p.user_id=c.user_id WHERE c.slug=? AND p.account_status='active' LIMIT 1",
    )
      .bind(referralSlug)
      .first<{ user_id: string }>();
    if (!code)
      return fail("Pozvánkový kód neexistuje nebo už není aktivní.", 404);
    if (code.user_id === me) return fail("Nelze použít vlastní pozvánku.", 400);
    const inserted = await env.DB.prepare(
      "INSERT OR IGNORE INTO referrals (id,referrer_user_id,referred_user_id,referral_slug,invite_source) VALUES (?,?,?,?,?)",
    )
      .bind(
        crypto.randomUUID(),
        code.user_id,
        me,
        referralSlug,
        sourceOf(body.source),
      )
      .run();
    return Response.json({ ok: true, claimed: inserted.meta.changes === 1 });
  } catch (cause) {
    if (cause instanceof CloudflareAuthUnavailableError)
      return fail(cause.message, 503);
    return fail("Pozvánku se nepodařilo uložit.", 500);
  }
}
