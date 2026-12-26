/** Server-only Bank iD connection. Only production issuer can grant a real title. */
import { env } from "cloudflare:workers";
import { base64url, createRemoteJWKSet, jwtVerify } from "jose";
import { syncLevels } from "./levels";
const config = env as typeof env & {
  BANKID_CLIENT_ID?: string;
  BANKID_CLIENT_SECRET?: string;
  BANKID_ISSUER?: string;
};
export function bankEnabled() {
  return !!(
    config.BANKID_CLIENT_ID &&
    config.BANKID_CLIENT_SECRET &&
    config.BANKID_ISSUER &&
    /^https:\/\/oidc\.bankid\.cz\/?$/.test(config.BANKID_ISSUER)
  );
}
async function digest(s: string) {
  return base64url.encode(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)),
    ),
  );
}
const random = () =>
  base64url.encode(crypto.getRandomValues(new Uint8Array(32)));
function safeUrl(s: string) {
  const url = new URL(s);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".bankid.cz"))
    throw Error("Invalid Bank iD endpoint");
  return url;
}
async function request(url: URL, options?: RequestInit) {
  const r = await fetch(url, {
    ...options,
    redirect: "error",
    signal: AbortSignal.timeout(9000),
  });
  if (!r.ok) throw Error("Bank iD unavailable");
  return (await r.json()) as Record<string, string>;
}
export async function bankFlow(uid: string, url: URL, start: boolean) {
  if (
    !bankEnabled() ||
    !["https://www.agewinners.cz", "https://agewinners.cz"].includes(url.origin)
  )
    throw Error("Disabled");
  const issuer = config.BANKID_ISSUER!,
    client_id = config.BANKID_CLIENT_ID!,
    redirect_uri = url.origin + "/api/cloudflare/levels/bank";
  const discovery = await request(
    safeUrl(issuer.replace(/\/$/, "") + "/.well-known/openid-configuration"),
  );
  if (discovery.issuer !== issuer) throw Error("Issuer mismatch");
  if (start) {
    await syncLevels(env.DB, uid);
    const qualified = await env.DB.prepare(
      "SELECT 1 FROM aw_chances WHERE user_id=? AND route IS NOT NULL AND verified=0",
    )
      .bind(uid)
      .first();
    if (!qualified) throw Error("Not qualified");
    const state = random(),
      nonce = random(),
      verifier = random();
    await env.DB.prepare(
      "INSERT INTO aw_bank_requests VALUES(?,?,?,?,unixepoch()+600)",
    )
      .bind(state, uid, nonce, verifier)
      .run();
    const target = safeUrl(discovery.authorization_endpoint);
    target.search = new URLSearchParams({
      client_id,
      redirect_uri,
      scope: "openid profile.birthdate",
      response_type: "code",
      state,
      nonce,
      code_challenge: await digest(verifier),
      code_challenge_method: "S256",
    }).toString();
    return target;
  }
  const state = url.searchParams.get("state"),
    code = url.searchParams.get("code");
  if (!state || !code) throw Error("Incomplete authorization");
  const pending = await env.DB.prepare(
    "DELETE FROM aw_bank_requests WHERE state=? AND user_id=? AND expires>unixepoch() RETURNING nonce,verifier",
  )
    .bind(state, uid)
    .first<{ nonce: string; verifier: string }>();
  if (!pending) throw Error("Expired");
  const tokens = await request(safeUrl(discovery.token_endpoint), {
    method: "POST",
    body: new URLSearchParams({
      client_id,
      client_secret: config.BANKID_CLIENT_SECRET!,
      redirect_uri,
      code,
      code_verifier: pending.verifier,
      grant_type: "authorization_code",
    }),
  });
  const { payload } = await jwtVerify(
    tokens.id_token,
    createRemoteJWKSet(safeUrl(discovery.jwks_uri)),
    {
      issuer,
      audience: client_id,
      algorithms: ["RS256", "PS256", "ES256"],
      requiredClaims: ["sub", "iat", "exp", "nonce"],
      maxTokenAge: "10m",
    },
  );
  if (
    !payload.sub ||
    !tokens.access_token ||
    payload.nonce !== pending.nonce ||
    (payload.azp && payload.azp !== client_id) ||
    (Array.isArray(payload.aud) &&
      payload.aud.length > 1 &&
      payload.azp !== client_id)
  )
    throw Error("Invalid response");
  if (
    payload.at_hash &&
    payload.at_hash !==
      base64url.encode(
        base64url.decode(await digest(tokens.access_token)).slice(0, 16),
      )
  )
    throw Error("Token mismatch");
  const info = await request(safeUrl(discovery.userinfo_endpoint), {
    headers: {
      authorization: "Bearer " + tokens.access_token,
      Accept: "application/json",
    },
  });
  if (info.sub !== payload.sub || !/^\d{4}-\d{2}-\d{2}$/.test(info.birthdate))
    throw Error("Missing birthdate");
  const ref = await digest(issuer + "|" + client_id + "|" + payload.sub);
  const result = await env.DB.prepare(
    `INSERT INTO aw_verification(user_id,verified_at,reference)
 SELECT user_id,unixepoch(),? FROM user_profiles WHERE user_id=? AND account_status='active'
 AND is_ai_test_user=0 AND date(date_of_birth)=? ON CONFLICT(user_id) DO NOTHING`,
  )
    .bind(ref, uid, info.birthdate)
    .run();
  if (result.meta.changes !== 1) throw Error("Not verified");
  await syncLevels(env.DB, uid);
  return new URL("/stats?section=power-score&bank=ok", url);
}
