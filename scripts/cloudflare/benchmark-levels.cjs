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
    .filter((f) => f.endsWith(".sql") && f < "0015"))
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

  let baseline;
  for (const mode of ["before", "after"]) {
    if (mode === "after")
      for (const f of fs.readdirSync(dir).filter((f) => f.startsWith("0015")))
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
    function load(f) {
      const src =
        mode === "before"
          ? cp.execFileSync("git", ["show", "750961b:" + f], {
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
      )(exp, require);
      return exp;
    }

    const levels = load("lib/cloudflare/levels.ts");
    op = "initial";
    await levels.syncLevels(adapter);
    op = "settle";
    await levels.syncLevels(adapter);
    queries.length = 0;
    op = "cron";
    await levels.syncLevels(adapter);
    for (const q of queries)
      plans[q.slice(0, 35)] = (
        await db.prepare("EXPLAIN QUERY PLAN " + q).all()
      ).results.map((x) => x.detail);
    fs.writeFileSync(
      out + "/" + mode + ".json",
      JSON.stringify(plans, null, 2),
    );
    console.log(mode, meta);
    if (mode === "before") baseline = meta.cron[0];
    else {
      assert(meta.cron[0] < baseline);
      assert.equal(meta.cron[1], 0);
    }
  }
}
main()
  .catch((e) => {
    console.error(e.message.slice(0, 500), e.stack.split("\n").slice(-3));
    process.exitCode = 1;
  })
  .finally(() => mf.dispose());
