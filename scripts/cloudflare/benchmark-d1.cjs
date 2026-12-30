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
    .filter((f) => f.endsWith(".sql") && f < "0014"))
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
  await sql(
    series(1000) +
      "INSERT INTO notifications(user_id,type,is_read) SELECT CASE WHEN x%50=0 THEN 'b' ELSE 'c' END,'connection_request_received',x%100<>0 FROM seq",
  );
  for (const mode of ["before", "after"]) {
    if (mode === "after")
      for (const f of fs.readdirSync(dir).filter((f) => f.startsWith("0014") || f.startsWith("0015")))
        await sql(fs.readFileSync(dir + f, "utf8"));
    const meta = {},
      plans = {},
      queries = [];
    let op = "auth";
    const wrap = (s) => ({
      bind(...v) {
        return wrap(s.bind(...v));
      },
      async first(k) {
        let r = await this.all();
        return k ? r.results[0]?.[k] : r.results[0];
      },
      async all() {
        const r = await s.all();
        record(r);
        return r;
      },
      async run() {
        const r = await s.run();
        record(r);
        return r;
      },
      s,
    });
    const record = ({ meta: m }) => {
      let x = (meta[op] ??= [0, 0, 0]);
      x[0] += m.rows_read;
      x[1] += m.rows_written;
      x[2]++;
    };
    const adapter = {
      exec: (q) => db.exec(q),
      prepare(q) {
        queries.push(q);
        return wrap(db.prepare(q));
      },
      async batch(stmts) {
        const r = await db.batch(stmts.map((s) => s.s));
        if (op === "cron")
          console.log(
            "cron reads",
            r.map((x) => x.meta.rows_read),
          );
        r.forEach(record);
        return r;
      },
    };
    const modules = {
      "cloudflare:workers": { env: { DB: adapter } },
      "@/lib/cloudflare/runtime-auth": {
        getCloudflareReadSession: async () => ({ user: { id: "b" } }),
      },
    };
    function load(f) {
      const src =
        mode === "before"
          ? cp.execFileSync("git", ["show", "82fab1e:" + f], {
              encoding: "utf8",
            })
          : fs.readFileSync(f, "utf8");
      const exp = {};
      new Function(
        "exports",
        "require",
        ts.transpile(src, {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        }),
      )(exp, (k) => modules[k] ?? require(k));
      return exp;
    }
    const tips = (modules["@/lib/cloudflare/my-tip-results"] = load(
      "lib/cloudflare/my-tip-results.ts",
    ));
    const route = load("app/api/cloudflare/my-tips/route.ts");
    op = "header";
    const count = await tips.headerCounts(adapter, "b");
    console.log(mode, count, meta);
    plans.header = (
      await db
        .prepare("EXPLAIN QUERY PLAN " + queries[0])
        .bind("b", Date.now(), ...(queries[0].includes("?3") ? [null] : []))
        .all()
    ).results.map((x) => x.detail);
    op = "page";
    const page = await (
      await route.GET(
        new Request("https://example.test/api/cloudflare/my-tips"),
      )
    ).json();
    assert.equal(page.groups?.length, 10, JSON.stringify(page).slice(0, 140));
    op = "focus";
    const focus = await (
      await route.GET(
        new Request(
          "https://example.test/api/cloudflare/my-tips?imageId=1&postId=1",
        ),
      )
    ).json();
    assert.equal(focus.groups?.length, 1);
    op = "unread";
    await adapter
      .prepare(
        "SELECT COUNT(*) count FROM notifications WHERE user_id=? AND is_read=0",
      )
      .bind("b")
      .first();
    op = "feed";
    await load("lib/cloudflare/feed-repository.ts").getCloudflareFeedBatch(
      adapter,
      { trustedUserId: "b" },
    );
    const levels = load("lib/cloudflare/levels.ts");
    plans.power = (
      await db.prepare("EXPLAIN QUERY PLAN SELECT * FROM aw_power").all()
    ).results.map((x) => x.detail);
    op = "metrics";
    const metrics = await load(
      "lib/cloudflare/aw-metrics.ts",
    ).getCurrentAwMetrics(adapter, "b");
    // Compare the additional projection with the canonical owner count.
    if (mode === "after") {
      const expected = await db.prepare("SELECT COUNT(*) AS n FROM aw_photos WHERE user_id=?").bind("b").first();
      assert.equal(metrics.photos, expected.n);
      delete metrics.photos; // Historical baseline only includes the other fields.
    }
    op = "warmup";
    await levels.syncLevels(adapter);
    op = "cron";
    await levels.syncLevels(adapter);
    op = "auth";
    const auth = load("lib/cloudflare/auth.ts").createCloudflareAuth({
      database: adapter,
      secret: crypto.randomUUID() + crypto.randomUUID(),
      baseURL: "https://example.test",
      trustedOrigins: ["https://example.test"],
      requireEmailVerification: true,
      allowUserCreation: false,
      canCreateSession: async () => true,
    });
    const ctx = await auth.$context;
    await ctx.checkSchema?.();
    console.log(
      "schema",
      queries.filter((q) => q.includes("pragma_table_info")).length,
    );
    op = "notifyWrite";
    await adapter
      .prepare(
        "INSERT INTO notifications(user_id,type,is_read) VALUES('c','level_up',1)",
      )
      .run();
    await db
      .prepare(
        "DELETE FROM notifications WHERE id=(SELECT MAX(id) FROM notifications)",
      )
      .run();
    op = "guessWrite";
    await adapter
      .prepare(
        "INSERT INTO age_guesses(image_id,guesser_user_id,guessed_age) VALUES(42,'b',50)",
      )
      .run();
    await db
      .prepare(
        "DELETE FROM age_guesses WHERE image_id=42 AND guesser_user_id='b'",
      )
      .run();
    console.log(mode, meta);
    fs.writeFileSync(
      out + "/" + mode + "-d1.json",
      JSON.stringify({ meta, plans, count, page, focus, metrics }, null, 2),
    );
    if (mode === "after") {
      assert.equal(meta.auth, undefined);
      const old = JSON.parse(fs.readFileSync(out + "/before-d1.json"));
      for (const [k, v] of Object.entries({ count, page, focus, metrics }))
        assert.deepEqual(v, old[k]);
    }
  }
}
main()
  .catch((e) => {
    console.error(e.message.slice(0, 400), e.stack.split("\n").slice(-4));
    process.exitCode = 1;
  })
  .finally(() => mf.dispose());
