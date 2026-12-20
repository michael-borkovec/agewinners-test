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
let me = "";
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
