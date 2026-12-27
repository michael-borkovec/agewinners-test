/** Local D1 comparison on deterministic synthetic data. */
const { Miniflare } = require("miniflare"),
  { unstable_splitSqlQuery: split } = require("wrangler"),
  fs = require("fs"),
  ts = require("typescript"),
  cp = require("child_process"),
  assert = require("node:assert/strict");
const mf = new Miniflare(
  require("miniflare").convertV4MiniflareOptions({
    workers: [
      {
        compatibilityDate: "2026-01-01",
        modules: true,
        script: 'export default {fetch(){return new Response("OK")}}',
        d1Databases: ["DB"],
      },
    ],
  }),
);
const dir = "cloudflare/d1/migrations/";
async function main() {
  const out = fs.mkdtempSync(
    require("node:path").join(require("node:os").tmpdir(), "aw-perf-"),
  );
  console.log("Synthetic results:", out);
  const db = await mf.getD1Database("DB");
  const sql = async (q) => {
    for (const s of split(q)) {
      if (s.startsWith("PRAGMA foreign_keys")) continue;
      try {
        await db.prepare(s).run();
      } catch (e) {
        console.error(s.slice(0, 120));
        throw e;
      }
    }
  };
  for (const f of fs
    .readdirSync(dir)
    .sort()
    .filter((f) => f.endsWith(".sql") && f <= "0014_d1_read_indexes.sql"))
    await sql(fs.readFileSync(dir + f, "utf8"));
  const users =
    "INSERT INTO auth_users(id,name,email,email_verified,created_at,must_reset_password,updated_at) VALUES('a','A','a@example.org',1,1,0,1),('b','B','b@example.org',1,1,0,1),('c','C','c@example.org',1,1,0,1)";
  await sql(users);
  const series = (n) =>
    "WITH RECURSIVE seq(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM seq WHERE x<" +
    n +
    ") ";
  await sql(
    series(100) +
      "INSERT INTO posts(id,author_user_id,text) SELECT x,'a','post' FROM seq",
  );
  await sql(
    series(400) +
      "INSERT INTO images(id,uploader_user_id,storage_path,public_url,taken_at,real_age_years,visibility) SELECT x,'a','test/'||x,'',date('now'),50,'everyone' FROM seq",
  );
  await sql(
    "INSERT INTO post_images(post_id,image_id) SELECT 1+(id-1)/4,id FROM images",
  );
  await sql(
    "INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age,created_at) SELECT id,'b',47,datetime('now','-6 days') FROM images WHERE id%4=1 OR id<=40",
  );
  await sql(
    "INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age,created_at) SELECT id,'c',49,datetime('now','-110 days') FROM images",
  );

  const file = "lib/cloudflare/feed-repository.ts";
  function load(src) {
    const exp = {};
    new Function(
      "exports",
      "require",
      ts.transpile(src, {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      }),
    )(exp, require);
    return exp;
  }
  const old = (f) =>
    cp.execFileSync(
      "git",
      ["show", "7ea96dbabe6e2fb6a683459602b95e0cf3e7601e:" + f],
      { encoding: "utf8" },
    );
  const original = old(file);
  const cards = "lib/cloudflare/post-card-repository.ts";
  const latest = fs.readFileSync(file, "utf8");
  const variants = { original, latest };
  for (const scenario of ["single", "multi"]) {
    console.log(scenario);
    if (scenario === "multi") {
      await sql(
        series(20) +
          "INSERT INTO auth_users(id,name,email,email_verified,created_at,must_reset_password,updated_at) SELECT 'u'||x,'Name'||x,'bench'||x||'@example.org',1,1,0,1 FROM seq",
      );
      await sql(
        "UPDATE posts SET author_user_id='u'||(1+(id-1)%20); UPDATE images SET uploader_user_id='u'||(1+CAST((id-1)/4 AS INTEGER)%20)",
      );
    }
    const expected = new Map(),
      now = new Date().toISOString();
    for (const deterministic of [false, true]) {
      if (deterministic && scenario === "multi")
        await sql(`
 INSERT INTO hidden_images(user_id,image_id) VALUES('b',42);
 INSERT INTO hidden_posts(user_id,post_id) VALUES('b',12);
 INSERT INTO blocked_users(blocker_user_id,blocked_user_id) VALUES('b','u1'),('u2','b');
 UPDATE images SET visibility='private' WHERE uploader_user_id='u3';
 UPDATE posts SET visibility='contacts' WHERE author_user_id IN ('u4','u5');
 INSERT INTO connections(id,user_id_a,user_id_b,requested_by,status) VALUES('ab','b','u5','b','accepted');
 UPDATE images SET hidden_by_admin=1 WHERE uploader_user_id='u6';
 INSERT INTO image_tags(image_id,tag) SELECT id,'test' FROM images WHERE id%2=0;
 UPDATE user_profiles SET role='moderator' WHERE user_id='a';
 `);
      for (const [name, src] of Object.entries(variants)) {
        const repo = load(src),
          hydrate = load(
            name === "original" ? old(cards) : fs.readFileSync(cards, "utf8"),
          );
        for (const [key, input] of Object.entries(
          deterministic
            ? {
                randomBatch: {},
                normal: { limit: 40 },
                small: { limit: 1 },
                hidden: { hiddenMode: "only" },
                include: { hiddenMode: "include", limit: 40 },
                tagged: { tags: ["test"] },
                privileged: { trustedUserId: "a", limit: 40 },
                own: { trustedUserId: "u3", limit: 40 },
              }
            : {
                default: {},
                allGuessed: { trustedUserId: "c" },
                empty: { tags: ["missing"] },
                hidden: { hiddenMode: "only" },
              },
        )) {
          const costs = [];
          const adapter = {
            prepare: (q) => ({
              bind: (...args) => ({
                all: async () => {
                  // Fix SQL time and tie breaks only during parity checks.
                  if (deterministic)
                    q = q
                      .replaceAll("'now'", "'" + now + "'")
                      .replace(/RANDOM\(\)/gi, "((image_id*7919+123)%104729)");
                  const r = await db
                    .prepare(q)
                    .bind(...args)
                    .all();
                  costs.push([r.meta.rows_read, r.meta.rows_written]);
                  if (key === "default")
                    fs.writeFileSync(
                      out +
                        "/" +
                        scenario +
                        "-plan-" +
                        name +
                        costs.length +
                        ".txt",
                      (
                        await db
                          .prepare("EXPLAIN QUERY PLAN " + q)
                          .bind(...args)
                          .all()
                      ).results
                        .map((x) => x.detail)
                        .join("\n"),
                    );
                  return r;
                },
              }),
            }),
          };
          const chosen = await repo.getCloudflareFeedBatch(adapter, {
            trustedUserId: "b",
            ...input,
          });
          const result = await hydrate.hydrateCloudflareFeedCards(
            adapter,
            input.trustedUserId || "b",
            chosen,
          );
          assert(costs.every(([, w]) => w === 0));
          if (!deterministic) {
            console.log(name, key, result.length, costs);
            continue;
          }
          if (name === "original") expected.set(key, { chosen, result });
          else assert.deepEqual({ chosen, result }, expected.get(key));
          if (scenario === "multi") {
            // Only two images from post 12 can pass the per-author cap.
            if (key === "hidden")
              assert.deepEqual(
                chosen.map((x) => x.imageId).sort(),
                [42, 46, 47],
              );
            if (key === "normal") {
              const authors = new Set(chosen.map((x) => x.authorUserId));
              for (const id of ["u1", "u2", "u3", "u4", "u6"])
                assert(!authors.has(id));
              assert(authors.has("u5"));
            }
            if (key === "own")
              assert(!chosen.some((x) => x.authorUserId === "u3"));
          }
        }
      }
    }
    console.log("Matching feed and card results:", expected.size);
  }
}
main()
  .catch((e) => {
    console.error(e.message.slice(0, 900), e.stack.split("\n").slice(-4));
    process.exitCode = 1;
  })
  .finally(() => mf.dispose());
