/** Regression cases for D1 social visibility, private history and invitation attribution. */
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
export async function testSocial({ db, modules, adapter, load, get, levels }) {
  const profiles = (modules["@/lib/social/profiles"] = load(
    "lib/social/profiles.ts",
  ));
  const sources = (modules["@/lib/social/sources"] = load(
    "lib/social/sources.ts",
  ));
  const registration = (modules["@/lib/cloudflare/registration"] = load(
    "lib/cloudflare/registration.ts",
  ));
  modules["@/lib/cloudflare/levels"] = levels;
  modules["@/lib/cloudflare/aw-metrics"] = load("lib/cloudflare/aw-metrics.ts");
  modules["@/lib/demo-account"] = { isDemoEmail: () => false };
  modules["@/lib/cloudflare/profile-repository"] = {
    findCloudflareOwnProfile: async () => ({
      accountStatus: "active",
      dateOfBirth: "1999-01-01",
    }),
  };
  let session = { user: { id: "a" } };
  modules["@/lib/cloudflare/runtime-auth"] = {
    getCloudflareSession: () => session,
    getCloudflareReadSession: () => session,
    CloudflareAuthUnavailableError: class extends Error {},
  };
  const old = new DatabaseSync(":memory:"),
    dir = "cloudflare/d1/migrations/";
  for (const f of readdirSync(dir)
    .sort()
    .filter((f) => f < "0013"))
    old.exec(readFileSync(dir + f, "utf8"));
  old.exec(
    "INSERT INTO auth_users(id,name,email,email_verified,created_at,must_reset_password,updated_at) VALUES('u','U','u@example.org',1,1,0,1); INSERT OR IGNORE INTO user_profile_contacts(user_id) VALUES('u'); UPDATE user_profile_contacts SET instagram_url='https://instagram.com/demo',facebook_url='https://facebook.com/demo',facebook_url_hidden=1,social_links_visibility='contacts'",
  );
  old.exec(readFileSync(dir + "0013_social_and_sources.sql", "utf8"));
  const before = old.prepare("SELECT * FROM user_profile_contacts").get();
  const migrated = profiles.readLinks(before);
  assert.equal(migrated.find((l) => l.id === "facebook").audience, "private");
  assert.equal(migrated.find((l) => l.id === "instagram").audience, "contacts");
  assert.equal(migrated.find((l) => l.id === "linkedin").audience, "private");
  old.close();
  const route = load("app/api/cloudflare/profile/me/route.ts");
  const other = load("app/api/cloudflare/profiles/[userId]/route.ts");
  const post = (body, origin = "https://example.org") =>
    new Request("https://example.org/api", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const save = (id, url, audience) =>
    route.PATCH(post({ action: "social", id, url, audience }));
  for (const [id, , host, example] of profiles.networks)
    assert.equal(
      profiles.profileUrl(
        id,
        "https://" + host + "/" + example + "?utm_source=abc",
      ),
      "https://" + host + "/" + example,
    );
  assert.equal(
    profiles.profileUrl("instagram", "https://instagram.com.example.org/foo"),
    null,
  );
  assert.equal(
    profiles.profileUrl(
      "facebook",
      "https://facebook.com/profile.php?id=123&src=s",
    ),
    "https://facebook.com/profile.php?id=123",
  );
  assert.equal(
    (await save("instagram", "javascript:alert(1)", "everyone")).status,
    400,
  );
  assert.equal((await save("instagram", "@klara", "contacts")).status, 200);
  assert.equal((await save("linkedin", "klara", "everyone")).status, 200);
  assert.equal((await save("facebook", "klara", "private")).status, 200);
  assert.equal(
    (
      await route.PATCH(
        post({
          social_links_visibility: "private",
          public_email: "a@example.org",
          public_email_hidden: false,
        }),
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await route.PATCH(
        post(
          { action: "social", id: "x", url: "klara", audience: "everyone" },
          "https://elsewhere.org",
        ),
      )
    ).status,
    403,
  );
  const read = async () =>
    (
      await (
        await other.GET(post({}), { params: Promise.resolve({ userId: "a" }) })
      ).json()
    ).profile;
  session.user.id = "b";
  let p = await read();
  assert.equal(p.linkedin_url, "https://linkedin.com/in/klara");
  assert.equal(p.instagram_url, null);
  assert.equal(p.facebook_url, null);
  assert.equal(p.public_email, null);
  assert.equal(p.social_audiences, undefined);
  db.exec(
    "INSERT INTO connections(id,user_id_a,user_id_b,requested_by,status) VALUES('social','a','b','a','accepted')",
  );
  p = await read();
  assert.equal(p.instagram_url, "https://instagram.com/klara");
  assert.equal(p.public_email, null);
  assert.equal(p.facebook_url, null);
  db.exec(
    "INSERT INTO blocked_users(blocker_user_id,blocked_user_id) VALUES('b','a')",
  );
  p = await read();
  assert.equal(p.instagram_url, null);
  assert.equal(p.linkedin_url, null);
  session = null;
  assert.equal((await save("x", "klara", "everyone")).status, 401);
  const landing = load("app/api/cloudflare/invite-open/route.ts");
  for (const slug of ["abcdef", "abcdefgh", "abcdefghij"])
    assert.equal(sources.slugOf(slug), slug);
  for (const slug of ["a", "abcdefghijk", "ab/cdef", "abcdef?"])
    assert.equal(sources.slugOf(slug), "");
  assert.equal(sources.sourceOf("__proto__"), "unknown");
  db.exec("INSERT INTO referral_codes(user_id,slug) VALUES('c','abcdefghij')");
  assert.equal(
    (
      await landing.POST(
        post({ slug: "abcdefghij", source: "qr" }, "https://elsewhere.org"),
      )
    ).status,
    403,
  );
  for (const slug of ["notreal", "abcdefghij", "abcdefghij"])
    await landing.POST(post({ slug, source: "qr" }));
  const signUp = (userId, referralSource) =>
    registration.saveCloudflareRegistration(adapter, userId, {
      dateOfBirth: "1980-01-01",
      referralSlug: "abcdefghij",
      referralSource,
    });
  await signUp("c", "qr");
  await signUp("b", "qr");
  await signUp("b", "linkedin");
  assert.equal(
    get("SELECT count(*) n FROM referrals WHERE referrer_user_id='c'").n,
    1,
  );
  session = { user: { id: "c", email: "c@example.org" } };
  const ref = load("app/api/cloudflare/referrals/route.ts");
  const summary = async () => await (await ref.GET(post({}))).json();
  let result = await summary();
  assert.deepEqual(result.sources, [
    { source: "qr", registered: 1, opens: 2, activated: 0 },
  ]);
  db.exec(
    "UPDATE referrals SET activated_at=datetime('now','-31 days'),bonus_expires_at=datetime('now','-1 day') WHERE referred_user_id='b'",
  );
  result = await summary();
  assert.equal(result.sources[0].activated, 1);
  assert.equal(result.rows[0].status, "expired");
  const my = load("app/api/cloudflare/levels/route.ts");
  const own = await (await my.GET(post({}))).json();
  assert.ok(own.tiers.length);
  assert.equal(own.data.min_account_days, 120);
  console.log(
    "Privacy migration, D1 audiences and blocking, referral source, duplicate registration, expiry and private history OK",
  );
}
