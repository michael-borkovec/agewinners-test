/** Advance SQLite time and compare every scheduled result to the ungated batch. */
const { DatabaseSync } = require("node:sqlite"),
  ts = require("typescript"),
  fs = require("fs"),
  assert = require("node:assert/strict");
const src = fs.readFileSync("lib/cloudflare/levels.ts", "utf8"),
  levels = {};
new Function(
  "exports",
  ts.transpile(src, {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  }),
)(levels);
const db = new DatabaseSync(":memory:");
let seconds = 0;
db.function("test_clock", () =>
  new Date(Date.UTC(2026, 11, 28, 12) + seconds * 1000).toISOString(),
);
const clock = (q) =>
  q
    .replaceAll("'now'", "test_clock()")
    .replaceAll("unixepoch()", "unixepoch(test_clock())");
const dir = "cloudflare/d1/migrations/";
for (const f of fs.readdirSync(dir).sort()) {
  let q = fs.readFileSync(dir + f, "utf8");
  db.exec(q.replace(/CREATE VIEW aw_[^;]+;/gi, clock));
}
db.exec(`
INSERT INTO auth_users(id,name,email,email_verified,created_at,must_reset_password,updated_at) VALUES('a','Anna','a@example.org',1,1,0,1),('b','Bob','b@example.org',1,1,0,1);
UPDATE user_profiles SET date_of_birth='1980-12-29';
INSERT INTO images(uploader_user_id,storage_path,public_url,taken_at,real_age_years,visibility,created_at) VALUES('a','test','',date(test_clock()),41,'everyone',datetime(test_clock(),'-90 days','+2 hours'));
INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age,created_at) VALUES(1,'b',39,datetime(test_clock(),'-90 days','+1 hour'));
INSERT INTO image_moderation_events(uploader_user_id,event_type,moderator_user_id,created_at) VALUES('b','rejected_and_deleted','a',datetime(test_clock(),'-360 days','+3 hours'));
INSERT INTO referrals(id,referrer_user_id,referred_user_id,referral_slug,activated_at,bonus_expires_at) VALUES('r','b','a','test',test_clock(),datetime(test_clock(),'+4 hours'));
`);
const run = () =>
  levels.syncLevels({
    prepare: clock,
    batch: (qs) => {
      for (const q of qs) db.exec(q);
    },
  });
async function verify(time, change = "") {
  seconds = time;
  db.exec(change);
  db.exec("SAVEPOINT initial");
  await run();
  const tables = [
    "aw_members",
    "aw_samples",
    "aw_history_v2",
    "aw_periods",
    "notifications",
  ];
  const snapshot = () =>
    tables.map((t) =>
      db.prepare("SELECT * FROM " + t + " ORDER BY rowid").all(),
    );
  if (time === 3) assert(db.prepare("SELECT * FROM aw_sync_clock").get());
  const actual = snapshot(),
    marker = db.prepare("SELECT * FROM aw_sync_clock").get();
  db.exec("ROLLBACK TO initial; DELETE FROM aw_sync_clock");
  await run();
  assert.deepEqual(actual, snapshot(), "clock " + time);
  db.exec("RELEASE initial; DELETE FROM aw_sync_clock");
  if (marker)
    db.prepare("INSERT INTO aw_sync_clock VALUES(1,?,0)").run(marker.due);
}
async function test() {
  for (const t of [
    0, 1, 2, 3, 3599, 3600, 3601, 3602, 7199, 7200, 7201, 7202, 10799, 10800,
    10801, 10802, 14399, 14400, 14401, 14402, 14403,
  ])
    await verify(t);
  await verify(
    15000,
    "UPDATE aw_members SET tier=2,below_since=unixepoch(test_clock())-30*86400+60 WHERE user_id='a'",
  );
  for (const t of [15001, 15059, 15060, 15061, 15062, 43200, 43201, 43202])
    await verify(t);
  await verify(43203, "UPDATE images SET taken_at='2010-01-01'");
  await verify(43204, "UPDATE user_profiles SET allow_age_visible=0");
  await verify(43205, "DELETE FROM age_guesses");
  console.log("Clock and invalidation parity OK");
}
test().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
