/** Run migrations and verify article isolation and AW score triggers on an empty SQLite DB. */
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const db = new DatabaseSync(":memory:");
const dir = "cloudflare/d1/migrations/";
for (const f of readdirSync(dir).sort()) db.exec(readFileSync(dir + f, "utf8"));
db.exec(`INSERT INTO auth_users(id,name,email,email_verified,created_at,must_reset_password,updated_at) VALUES('a','Anna','a@example.org',1,1,0,1),('b','Bob','b@example.org',1,1,0,1);
INSERT INTO inspiration VALUES('story','a','Title','Intro','Body','[]','public','gate','alias','now',1,NULL);
INSERT INTO images(uploader_user_id,storage_path,public_url,taken_at,real_age_years,visibility) VALUES('a','inspiration/1','',date('now'),41,'private');
INSERT INTO inspiration_media VALUES('story',1,last_insert_rowid(),date('now'),x'ff');
INSERT INTO inspiration_answers(article,viewer,guesses,submitted,reveal,origin) VALUES ('story','b','[40]',1,1,'article');`);
const get = (sql) => db.prepare(sql).get();
assert.equal(get("SELECT aw_age_image FROM images").aw_age_image, 40);
assert.equal(
  get("SELECT aw_guesses_count FROM user_profiles WHERE user_id='b'")
    .aw_guesses_count,
  1,
);
assert.equal(get("SELECT count(*) n FROM post_images").n, 0);
assert.throws(
  () => db.exec("INSERT INTO post_images(post_id,image_id) VALUES(1,1)"),
  /article_only/,
);
assert.throws(() =>
  db.exec(
    "INSERT INTO inspiration_answers(article,viewer,guesses,submitted,reveal,origin) VALUES ('story','b','[39]',1,1,'article')",
  ),
);
db.exec("DELETE FROM inspiration");
assert.equal(get("SELECT count(*) n FROM age_guesses").n, 0);
assert.equal(
  get("SELECT aw_guesses_count FROM user_profiles WHERE user_id='b'")
    .aw_guesses_count,
  0,
);
console.log("Migrations, AW scoring, separation, uniqueness and cleanup OK");
import ts from "typescript";
let me = "", demo = false;
const adapter = {
  prepare(sql) {
    let values = [];
    const statement = db.prepare(sql);
    function args() {
      return sql.includes("?1")
        ? [Object.fromEntries(values.map((v, i) => [String(i + 1), v]))]
        : values;
    }
    return {
      bind(...v) {
        values = v.map((x) =>
          x instanceof ArrayBuffer ? new Uint8Array(x) : x,
        );
        return this;
      },
      first(k) {
        const row = statement.get(...args());
        return k ? row?.[k] : row;
      },
      all() {
        return { results: statement.all(...args()) };
      },
      run() {
        return { meta: statement.run(...args()) };
      },
    };
  },
  batch(list) {
    list.forEach((s) => s.run());
  },
};
const modules = {
  "cloudflare:workers": { env: { DB: adapter } },
  "./runtime-auth": {
    getCloudflareDemoSession: () => demo ? {user:{id:"demo"}} : null,
    getCloudflareDemoPersona: () => demo ? {id:"b"} : null,
    getCloudflareSession: () => (me ? { user: { id: me } } : null),
  },
  "./profile-repository": { isCloudflareAccountActive: () => true },
};
function load(path) {
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const result = {};
  new Function("require", "exports", code)((key) => modules[key], result);
  return result;
}
modules["../inspiration"] = modules["@/lib/inspiration"] =
  load("lib/inspiration.ts");
modules["@/lib/cloudflare/inspiration-db"] = load(
  "lib/cloudflare/inspiration-db.ts",
);
const results = (modules["@/lib/cloudflare/my-tip-results"] = load(
  "lib/cloudflare/my-tip-results.ts",
));
const { POST, GET } = load("app/api/cloudflare/inspiration/route.ts");
const send = async (body) =>
  POST(
    new Request("https://example.org", {
      method: "POST",
      headers: {
        origin: "https://example.org",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    }),
  );
const read = async (q) =>
  (await GET(new Request("https://example.org/?" + q))).json();
db.exec(
  "UPDATE user_profiles SET date_of_birth='1980-01-01' WHERE user_id='a'",
);
for (const timing of ["now", "later"]) {
  me = "a";
  const { id, error } = await (
    await send({
      action: "create",
      title: "Červený surf",
      intro: "Intro",
      body: timing === "now" ? "Bylo mi 42 let" : "Bylo mi [[42|tajné]] let",
      topics: ["Moje cesta"],
      mode: timing === "now" ? "gate" : "mask",
      alias: "Autorka příběhu",
      scope: "public",
      timing,
      photos: [
        { taken: "2022-01-01", data: "/9j/" },
        { taken: "2023-01-01", data: "/9j/" },
      ],
    })
  ).json();
  assert.ok(id, error);
  me = "";
  const item = async () => (await read("id=" + id)).items[0];
  assert.equal((await item()).profile, null);
  assert.equal(
    (await item()).body,
    timing === "now" ? "" : "Bylo mi tajné let",
  );
  assert.equal((await read("")).member, false);
  assert.ok((await read("q=CERVENY")).items.some((x) => x.id === id));
  assert.ok(!(await read("q=42")).items.some((x) => x.id === id));
  assert.equal(
    (await read("q=tajne")).items.some((x) => x.id === id),
    timing === "later",
  );
  assert.ok(!JSON.stringify(await item()).includes("Bylo mi 42"));
  assert.equal(
    (await send({ action: "guess", id, guesses: [39, 45] })).status,
    401,
  );
  const preview = (guesses) => POST(new Request("https://example.org/?preview=1", {
    method:"POST", headers:{origin:"https://example.org","content-type":"application/json"},
    body:JSON.stringify({id,guesses})
  }));
  const photo = () => GET(new Request("https://example.org/?id="+id+"&photo=1"));
  demo = true;
  assert.equal((await preview([39,45])).status,404);
  assert.equal((await photo()).status,404);
  db.exec("UPDATE user_profiles SET is_ai_test_user=1 WHERE user_id='a'");
  demo = false;
  assert.equal((await preview([39,45])).status,404);
  assert.equal((await photo()).status,404);
  demo = true;
  db.prepare("UPDATE inspiration SET scope='members' WHERE id=?").run(id);
  assert.equal((await preview([39,45])).status,404);
  assert.equal((await photo()).status,404);
  db.prepare("UPDATE inspiration SET scope='public' WHERE id=?").run(id);
  const before = get("SELECT total_changes() n").n;
  assert.equal((await item()).demoQuiz,true);
  assert.equal((await item()).open,false);
  assert.equal((await photo()).status,200);
  assert.equal((await preview([39])).status,400);
  assert.equal((await preview([39,117])).status,400);
  const unlocked = await (await preview([39,45])).json();
  assert.equal(unlocked.body,"Bylo mi 42 let");
  assert.deepEqual(unlocked.ages,[42,43]);
  assert.equal(unlocked.profile,null);
  assert.equal((await item()).open,false);
  assert.equal(get("SELECT total_changes() n").n,before);
  db.exec("UPDATE user_profiles SET is_ai_test_user=0 WHERE user_id='a'");
  demo = false;
  console.log("Demo AI-only, complete answers and no writes OK:",timing);
  me = "b";
  assert.equal(
    (await send({ action: "guess", id, guesses: [39] })).status,
    400,
  );
  assert.equal(
    (await send({ action: "guess", id, guesses: [39, 45] })).status,
    200,
  );
  assert.deepEqual((await item()).ages, timing === "now" ? [42, 43] : []);
  assert.equal(
    (await item()).body,
    timing === "now" ? "Bylo mi 42 let" : "Bylo mi tajné let",
  );
  const publicTips = await read("tab=publicTips");
  assert.ok(publicTips.items.some((x) => x.id === id));
  const byAuthor = await read("author=a");
  assert.equal(
    byAuthor.items.some((x) => x.id === id),
    timing === "now",
  );
  assert.deepEqual(await read("related=1"), []);
  await read("counts");
  await read("tab=tips");
}
console.log(
  "Guest, authenticated submission, instant and delayed disclosure OK",
);
assert.equal((await read("counts")).tips, 0);
db.exec(`INSERT INTO posts(id,author_user_id,text) VALUES (101,'a','multi'),(102,'a','single');
INSERT INTO images(id,uploader_user_id,storage_path,public_url,taken_at,real_age_years,visibility)
SELECT id,'a','p/'||id,'',date('now'),41,'everyone' FROM (SELECT 101 id UNION SELECT 102 UNION SELECT 103);`);
db.exec(`INSERT INTO post_images(post_id,image_id) VALUES(101,101),(101,103),(102,102);
INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age,created_at)
VALUES(101,'b',39,datetime('now','-40 days')),(102,'b',42,datetime('now','-1 day'));`);
assert.equal((await read("counts")).tips, 0, "partial and identity-only");
db.exec(`INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age,created_at)
VALUES(103,'b',39,datetime('now','-40 days'));
DELETE FROM age_guesses WHERE image_id=102;
INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age,created_at)
VALUES(102,'b',42,datetime('now','-40 days'));`);
await send({ action: "seen", page: "tips" });
assert.equal((await read("counts")).tips, 2);
db.exec("UPDATE posts SET visibility='private' WHERE id=102");
assert.equal((await read("counts")).tips, 1);
db.exec("UPDATE posts SET visibility='everyone' WHERE id=102");
const versions = await results.unreadForPage(adapter, me, [101, 102]);
assert.equal(versions.size, 2);
const view = (version) =>
  send({ action: "tipViews", receipts: [{ postId: 101, version }] });
assert.equal((await view(-1)).status, 400);
await view(versions.get(101) + 1);
assert.equal((await read("counts")).tips, 2);
for (let i = 0; i < 2; i++) {
  assert.equal((await view(versions.get(101))).status, 200);
  assert.equal((await read("counts")).tips, 1);
}
assert.deepEqual(
  [...(await results.unreadForPage(adapter, me, [101, 102]))],
  [[102, versions.get(102)]],
);
console.log(
  "Full post disclosure, access, version and individual view receipts OK",
);
const levels = load("lib/cloudflare/levels.ts");
await levels.syncLevels(adapter);
await levels.syncLevels(adapter, "b");

await load("lib/cloudflare/feed-repository.ts").getCloudflareFeedBatch(
  adapter,
  { trustedUserId: "b" },
);
assert.equal(
  levels.completeMonths(
    Date.UTC(2025, 0, 31) / 1000,
    Date.UTC(2025, 1, 28) / 1000,
  ),
  1,
);
assert.equal(
  levels.completeMonths(
    Date.UTC(2025, 0, 15) / 1000,
    Date.UTC(2025, 1, 14) / 1000,
  ),
  0,
);
db.exec(`INSERT INTO auth_users(id,name,email,email_verified,created_at,must_reset_password,updated_at) VALUES('c','C','c@example.org',1,1,0,1);
UPDATE user_profiles SET date_of_birth=date('now','-60 years'),created_at=datetime('now','-200 days') WHERE user_id='c';
INSERT INTO posts(id,author_user_id,text) VALUES(500,'c','test');
INSERT INTO images(id,uploader_user_id,storage_path,public_url,taken_at,real_age_years,visibility)
VALUES(500,'c','check/500','',date('now','-4 years'),56,'everyone'),(501,'c','check/501','',date('now','-4 years'),56,'everyone');
INSERT INTO post_images(post_id,image_id) VALUES(500,500),(500,501);
INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age) VALUES(500,'b',54);`);
assert.equal(
  get("SELECT COUNT(*) n FROM aw_post_clock WHERE post_id=500").n,
  0,
);
const metrics = await load("lib/cloudflare/aw-metrics.ts").getCurrentAwMetrics(
  adapter,
  "c",
);
for (const uid of ["a","b","c"]) {
  const values = await load("lib/cloudflare/aw-metrics.ts").getCurrentAwMetrics(adapter, uid);
  const reference = db.prepare("SELECT real_age,aw_age,relative,score FROM aw_current WHERE user_id=?").get(uid);
  assert.deepEqual([values.realAge,values.awAge,values.relative,values.awScoreNormPct],
    [reference.real_age,reference.aw_age,reference.relative,reference.score]);
}
assert.equal(metrics.realAge, 60);
assert.equal(metrics.awAge, 58);
assert.ok(Math.abs(metrics.relative + 100 / 28) < 1e-8);
db.exec(
  "INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age) VALUES(501,'b',54)",
);
const k = get("select * from aw_post_clock where post_id=500");
assert.equal(k.opens, k.identity_at);
assert.equal(
  k.opens -
    get("select unixepoch(created_at) t from age_guesses where image_id=501").t,
  72 * 3600,
);
db.exec(`UPDATE aw_rules SET player=1,leader=2;
INSERT INTO images(id,uploader_user_id,storage_path,public_url,taken_at,real_age_years,visibility)
WITH RECURSIVE seq(i) AS (SELECT 510 UNION ALL SELECT i+1 FROM seq WHERE i<533) SELECT i,'c','p/'||i,'',date('now'),60,'everyone' FROM seq;`);
await levels.syncLevels(adapter);
assert.equal(get("select tier from aw_members where user_id='c'").tier, 2);
assert.equal(get("select r_score from aw_power where user_id='c'").r_score, 40);
assert.equal(
  get("select opens from aw_post_clock where post_id=500").opens,
  k.opens,
);
db.exec(`UPDATE aw_rules SET player=75,leader=135;`);
await levels.syncLevels(adapter, "c");
assert.ok(
  get("select below_since from aw_members where user_id='c'").below_since,
);
db.exec(
  "update aw_members set below_since=unixepoch()-30*86400 where user_id='c'",
);
await levels.syncLevels(adapter, "c");
assert.equal(get("select tier from aw_members where user_id='c'").tier, 0);
db.exec(`UPDATE aw_rules SET player=1,leader=2,min_tips=1,min_photos=1,min_people=1,min_new=1;
INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age) VALUES(510,'b',39);`);
await levels.syncLevels(adapter, "c");
db.exec("UPDATE aw_members SET since=unixepoch()-31*86400 WHERE user_id='c'");
assert.equal(get("SELECT min_account_days FROM aw_rules").min_account_days, 120);
assert.equal(get("SELECT min_tracking_days FROM aw_rules").min_tracking_days, 90);
db.exec("UPDATE user_profiles SET created_at=datetime('now','-119 days','-23 hours') WHERE user_id='c'");
await levels.syncLevels(adapter, "c");
assert.equal(
  get("SELECT winner FROM aw_members WHERE user_id='c'").winner,
  null,
);
db.exec("UPDATE user_profiles SET created_at=datetime('now','-120 days') WHERE user_id='c'");
assert.equal(get("SELECT COUNT(*) n FROM aw_verification").n, 0);
db.exec("UPDATE auth_users SET email_verified=0 WHERE id='c'");
await levels.syncLevels(adapter, "c");
assert.equal(get("SELECT winner FROM aw_members WHERE user_id='c'").winner, null);
db.exec("UPDATE auth_users SET email_verified=1 WHERE id='c'");
await levels.syncLevels(adapter, "c");
assert.equal(
  get("SELECT winner FROM aw_members WHERE user_id='c'").winner,
  "result",
);
db.exec(`UPDATE aw_rules SET exceptional=50;
INSERT INTO aw_samples VALUES('c',date('now','-95 days'),-1,15,150,30);`);
await levels.syncLevels(adapter, "c");
assert.equal(
  get("SELECT winner FROM aw_members WHERE user_id='c'").winner,
  "progress",
);
assert.equal((await levels.levelHistory(adapter, "c")).length, 1);
db.exec(
  "UPDATE aw_samples SET score=-50 WHERE user_id='c' AND day<date('now')",
);
await levels.syncLevels(adapter, "c");
assert.equal(
  get("SELECT winner FROM aw_members WHERE user_id='c'").winner,
  null,
);
assert.ok((await levels.levelHistory(adapter, "c"))[0].ended);
console.log(
  "Clock, present age, relative difference, feed, grace, evidence, title paths and months OK",
);
modules["@/lib/cloudflare/runtime-auth"] = {
  getCloudflareReadSession: () => ({ user: { id: "b" } }),
  CloudflareAuthUnavailableError: class extends Error {},
};
const tips = load("app/api/cloudflare/my-tips/route.ts");
const readTip = async () =>
  (
    await (
      await tips.GET(
        new Request("https://example.test/api/cloudflare/my-tips?imageId=500&postId=500"),
      )
    ).json()
  ).groups[0];
db.exec("INSERT INTO post_images(post_id,image_id) VALUES(500,511),(500,512); UPDATE images SET visibility='private' WHERE id=512");
db.exec("SAVEPOINT contact_check; UPDATE posts SET visibility='contacts' WHERE id=500; UPDATE images SET visibility='contacts' WHERE id=500");
assert.equal(await readTip(),undefined);
db.exec("INSERT INTO connections(id,user_id_a,user_id_b,requested_by,status) VALUES('read-test','b','c','c','accepted')");
assert.equal((await readTip()).postId,500);
db.exec("DELETE FROM connections WHERE id='read-test'");
assert.equal(await readTip(),undefined);
db.exec("ROLLBACK TO contact_check; RELEASE contact_check");
let partial=await readTip();
assert.deepEqual(partial.pendingIds,[511]);
assert.equal(partial.photos[0].opens,null);
assert.equal(partial.authorUserId,null);
db.exec("DELETE FROM post_images WHERE post_id=500 AND image_id=512; INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age) VALUES(511,'b',50)");
const completed=await readTip();
assert.equal(completed.pendingIds,undefined);
assert.equal(completed.photos.length,3);
assert.equal(new Set(completed.photos.map(p => p.opens)).size, 1);
assert.ok(completed.photos.every(p => p.contentRevealed === false));
assert.ok(completed.photos.every(p=>p.opens>Date.now()&&p.realAgeYears===null));
db.exec("DELETE FROM post_images WHERE post_id=500 AND image_id=511");
let maskedPost = await readTip();
assert.equal(maskedPost.authorUserId, null);
assert.equal(maskedPost.postText, null);
assert.equal(maskedPost.photos[0].realAgeYears, null);
db.exec(
  "UPDATE aw_deadlines SET identity_at=0,opens=0 WHERE guess_id=" + k.version,
);
let opened = await readTip();
assert.equal(opened.authorUserId, "c");
assert.equal(opened.postText, "test");
assert.equal(opened.photos[0].realAgeYears, 56);
const rules = load("lib/aw/level-rules.ts");
assert.equal(rules.validRules(get("SELECT * FROM aw_rules")), true);
assert.equal(
  rules.validRules({ ...get("SELECT * FROM aw_rules"), player: 10, leader: 1 }),
  false,
);
assert.equal((await levels.publicLevel(adapter, "c")).months, null);
console.log("Masked and open My Tips responses, rules and private history OK");

import {testSocial} from "./test-social.mjs";
await testSocial({db,modules,adapter,load,get,levels});
