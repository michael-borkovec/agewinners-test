/**
 * Reads and updates the signed-in account's introductory age-guess guidance.
 */
import { isJsonObject } from "@/lib/json-object";
import { env } from "cloudflare:workers";
import { getCloudflareSession, CloudflareAuthUnavailableError } from "@/lib/cloudflare/runtime-auth";

export const runtime = "edge";

const profileCondition = "user_id = ? AND account_status = 'active'";
const milestone = "CAST(COALESCE(aw_guesses_count, 0) / 30 AS INTEGER) * 30";
const headers = { "Cache-Control": "private, no-store" };

async function readPreference(userId: string) {
  const row = await env.DB.prepare(`SELECT introductory_guess_mode AS enabled,
    introductory_guess_answered AS answered, ${milestone} AS milestone
    FROM user_profiles WHERE ${profileCondition}`).bind(userId)
    .first<{ enabled: number; answered: number; milestone: number }>();
  if (!row) return Response.json({ error: "Profil není dostupný." }, { status: 403, headers });
  return Response.json({
    enabled: row.enabled === 1,
    pendingMilestone: row.enabled === 1 && row.milestone > row.answered ? row.milestone : null,
  }, { headers });
}

async function handle(request: Request) {
  try {
    const session = await getCloudflareSession(request);
    if (!session) return Response.json({ error: "Přihlášení je vyžadováno." }, { status: 401, headers });
    const userId = session.user.id;

    if (request.method === "PATCH") {
      const body = await request.json().catch(() => null);
      if (!isJsonObject(body) || typeof body.enabled !== "boolean") {
        return Response.json({ error: "Volba Úvodního režimu není platná." }, { status: 400, headers });
      }

      if (body.milestone === undefined) {
        await env.DB.prepare(`UPDATE user_profiles SET introductory_guess_mode = ?,
          introductory_guess_answered = ${milestone} WHERE ${profileCondition}`)
          .bind(Number(body.enabled), userId).run();
      } else {
        const answered = body.milestone;
        if (typeof answered !== "number" || !Number.isSafeInteger(answered) || answered < 30 || answered % 30 !== 0) {
          return Response.json({ error: "Počet tipů není platný." }, { status: 400, headers });
        }
        await env.DB.prepare(`UPDATE user_profiles SET introductory_guess_mode = ?, introductory_guess_answered = ?
          WHERE ${profileCondition} AND introductory_guess_mode = 1
          AND introductory_guess_answered < ? AND (${milestone}) >= ?`)
          .bind(Number(body.enabled), answered, userId, answered, answered).run();
      }
    }

    return await readPreference(userId);
  } catch (error) {
    if (!(error instanceof CloudflareAuthUnavailableError)) console.error("Introductory mode request failed", error);
    return Response.json({ error: "Úvodní režim se nepodařilo načíst nebo uložit." }, { status: 503, headers });
  }
}

export const GET = handle;
export const PATCH = handle;
