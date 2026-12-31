/** Inspiration API. All reads and writes scoped to the current viewer. */
import { headerCounts, recordTipViews, type TipReceipt } from "@/lib/cloudflare/my-tip-results";
import {
  db,
  delay,
  viewer,
  demoStoryAccess,
  select,
  contact,
  find,
  present,
  type Row,
} from "@/lib/cloudflare/inspiration-db";
import { masked, day, modes, scopes, topics } from "@/lib/inspiration";
export const runtime = "edge";
const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};
const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers });
const fail = (error = "Neplatné údaje.", status = 400) =>
  json({ error }, status);
const missing = () => fail("Článek není dostupný.", 404);
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams,
    id = q.get("id"),
    me = await viewer(request);
  if (q.has("counts")) {
    if (!me) return json({ tips: 0, network: 0 });
    return json(await headerCounts(db, me));
  }
  // Demo and signed-out readers must never fall through to the paginated article response.
  if (!me && (q.has("related") || q.has("posts"))) return json([]);
  if (q.has("related") && me) {
    const ids = (q.get("related") || "")
      .split(",")
      .map(Number)
      .filter((x) => Number.isSafeInteger(x) && x > 0)
      .slice(0, 40);
    const candidates = await db
      .prepare(
        select +
          " AND a.linked IN (SELECT value FROM json_each(?2)) AND a.scope!='draft' AND (a.mode='read' OR g.reveal<=?3) LIMIT 12",
      )
      .bind(me, JSON.stringify(ids), Date.now())
      .all<Row>();
    const links = [];
    for (const row of candidates.results) {
      if ((await present(row, me, true)).linked)
        links.push({ post: row.linked, id: row.id, title: row.title });
    }
    return json(links);
  }
  if (q.has("posts") && me)
    return json(
      (
        await db
          .prepare(
            "SELECT id,title FROM posts WHERE author_user_id=? AND visibility='everyone' AND NOT EXISTS(SELECT 1 FROM post_albums WHERE post_id=posts.id) AND coalesce(hidden_by_suspension,0)=0 ORDER BY id DESC LIMIT 100",
          )
          .bind(me)
          .all()
      ).results,
    );
  if (id) {
    const row = await find(me, id);
    if (!row) return missing();
    const demoQuiz = !me && await demoStoryAccess(request, row);
    if (q.has("photo")) {
      const slot = Number(q.get("photo"));
      if (!Number.isInteger(slot) || slot < 0 || (!me && !demoQuiz && slot > 0))
        return missing();
      const bytes = await db
        .prepare(
          "SELECT photo FROM inspiration_media WHERE article=? AND slot=?",
        )
        .bind(id, slot)
        .first<ArrayBuffer | number[]>("photo");
      return bytes
        ? new Response(Array.isArray(bytes) ? Uint8Array.from(bytes) : bytes, {
            headers: {
              ...headers,
              "Content-Type": "image/jpeg",
              "Cross-Origin-Resource-Policy": "same-origin",
            },
          })
        : missing();
    }
    return json({
      items: [{...await present(row, me, true), demoQuiz}],
      member: !!me,
      more: false,
      days: await delay(),
    });
  }
  const tab = q.get("tab") || "",
    topic = q.get("topic") || "",
    term = (q.get("q") || "").slice(0, 100);
  const signed =
    "(a.owner=?1 OR a.alias='' OR g.reveal<=?6 OR g.submitted<=?6-86400000)";
  const conditions: Record<string, string> = {
    mine: "a.owner=?1",
    saved: "x.saved=1",
    network: contact + " AND " + signed,
    publicTips: "a.scope='public' AND g.submitted IS NOT NULL",
    tips: "g.submitted IS NOT NULL",
    waiting: "g.reveal>unixepoch()*1000",
    revealed: "g.reveal<=unixepoch()*1000",
    quiz: "a.mode!='read'",
    locks: "a.mode='mask'",
  };
  const normalize = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
  const needle = normalize(term),
    skip = Math.max(0, Number(q.get("page")) | 0) * 12;
  const items = [];
  let matched = 0;
  for (let offset = needle ? 0 : skip; ;) {
    const where = Object.hasOwn(conditions, tab) ? conditions[tab] : "1";
    const rows = await db
      .prepare(
        select +
          ` AND (${where}) AND (?7='' OR (?1<>'' AND a.owner=?7 AND ${signed})) AND (a.scope!='draft' OR ?2='mine') AND instr(a.topics,?3)>0 ORDER BY ${["tips", "publicTips", "waiting", "revealed"].includes(tab) ? "g.submitted" : "a.created"} DESC,a.id LIMIT ?4 OFFSET ?5`,
      )
      .bind(
        me,
        tab,
        topic,
        needle ? 50 : 13,
        offset,
        Date.now(),
        q.get("author") || "",
      )
      .all<Row>();
    for (const row of rows.results) {
      const item = await present(row, me, false);
      if (needle) {
        const body = item.open
          ? row.body.replace(/\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g, "$1")
          : row.mode === "mask"
            ? masked(row.body)
            : "";
        if (
          !normalize(
            [item.title, item.intro, item.author, ...item.topics, body].join(
              " ",
            ),
          ).includes(needle) ||
          matched++ < skip
        )
          continue;
      }
      items.push(item);
      if (items.length === 13) break;
    }
    if (!needle || items.length === 13 || rows.results.length < 50) break;
    offset += rows.results.length;
  }
  return json({
    items: items.slice(0, 12),
    member: !!me,
    more: items.length > 12,
    days: await delay(),
  });
}
function validAnswers(guesses: unknown, count: number) {
  return Array.isArray(guesses) && guesses.length === count &&
    guesses.every(v => Number.isInteger(v) && v >= 16 && v <= 116);
}
export async function POST(request: Request) {
  if (
    request.headers.get("origin") !== new URL(request.url).origin ||
    request.headers.get("content-type") !== "application/json"
  )
    return fail("Nepovolený požadavek.", 403);
  const me = await viewer(request);
  if (new URL(request.url).searchParams.get("preview") === "1") {
    if (me || Number(request.headers.get("content-length")) > 4096) return fail();
    // Separate read-only preview. Never pass demo submissions to the write path.
    const preview = await request.json().catch(() => null) as {id?: string; guesses?: unknown} | null;
    if (typeof preview?.id !== "string" || !Array.isArray(preview.guesses)) return fail();
    const row = await find("", preview.id);
    if (!row || !await demoStoryAccess(request, row)) return missing();
    if (!validAnswers(preview.guesses, row.count)) return fail("Otipuj všechny fotografie.");
    const now = Date.now();
    const story = await present({...row, guesses: JSON.stringify(preview.guesses), submitted: now, reveal: now}, "", true);
    return json({...story, reveal: null, demoQuiz: true});
  }
  if (!me) return fail("Přihlas se prosím.", 401);
  if (Number(request.headers.get("content-length")) > 6500000) return fail();
  const b = (await request.json().catch(() => null)) as null | {
    action: string;
    page?: string;
    receipts?: TipReceipt[];
    id: string;
    title: string;
    intro: string;
    body: string;
    scope: string;
    mode: string;
    alias: string;
    timing: string;
    linked?: number;
    draft?: string;
    topics: string[];
    photos: { taken: string; data: string }[];
    cover?: { taken?: string; data: string };
    guesses: number[];
    shared?: boolean;
    reminder?: boolean;
  };
  if (!b || typeof b.action !== "string") return fail();
  const now = Date.now();
  if (b.action === "tipViews") {
    const rows = b.receipts;
    if (!Array.isArray(rows) || !rows.length || rows.length > 50 ||
        rows.some(r => !Number.isSafeInteger(r?.postId) || r.postId <= 0 ||
          !Number.isSafeInteger(r.version) || r.version <= 0)) return fail();
    await recordTipViews(db, me, rows);
    return json(true);
  }
  if (b.action === "seen") {
    if (b.page !== "network") return json(true);
    await db.prepare(`INSERT INTO inspiration_seen(viewer,tips,network) VALUES(?,0,?)
      ON CONFLICT(viewer) DO UPDATE SET network=excluded.network`)
      .bind(me, now).run();
    return json(true);
  }
  if (b.action === "create") {
    const { title, intro, body, scope, mode, alias, timing, photos, linked } =
      b;
    if (
      ![title, intro, body].every((x) => typeof x === "string" && x.trim()) ||
      title.length > 140 ||
      intro.length > 500 ||
      body.length > 40000 ||
      typeof scope !== "string" ||
      typeof mode !== "string" ||
      !Object.hasOwn(scopes, scope) ||
      !Object.hasOwn(modes, mode) ||
      !["", "Autor příběhu", "Autorka příběhu"].includes(alias) ||
      !["now", "later"].includes(timing) ||
      !Array.isArray(b.topics) ||
      !b.topics.length ||
      b.topics.length > 3 ||
      !b.topics.every((x: string) => topics.includes(x))
    )
      return fail();
    if (
      !Array.isArray(photos) ||
      photos.length > 6 ||
      (mode === "read") !== (photos.length === 0) ||
      (mode === "read" && alias) ||
      (timing === "now" && scope !== "public")
    )
      return fail();
    if (
      mode === "mask" &&
      (!body.includes("[[") ||
        /\[\[|\]\]/.test(body.replace(/\[\[[^\[\]]+\]\]/g, "")))
    )
      return fail("Zkontroluj označení skrytých slov.");
    if (mode !== "mask" && body.includes("[["))
      return fail("Pro označená slova zvol Skrývač.");
    if (linked && timing === "now") return fail();
    if (
      linked &&
      !(await db
        .prepare(
          "SELECT id FROM posts WHERE id=? AND author_user_id=? AND visibility='everyone' AND NOT EXISTS(SELECT 1 FROM post_albums WHERE post_id=posts.id)",
        )
        .bind(linked, me)
        .first())
    )
      return fail();
    const id = crypto.randomUUID();
    const dob = await db
      .prepare("SELECT date_of_birth FROM user_profiles WHERE user_id=?")
      .bind(me)
      .first<string>("date_of_birth");
    const changes = [
      db
        .prepare("INSERT INTO inspiration VALUES(?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(
          id,
          me,
          title,
          intro,
          body,
          JSON.stringify(b.topics),
          scope,
          mode,
          alias,
          timing,
          now,
          linked || null,
        ),
    ];
    for (const [slot, file] of [b.cover, ...photos].entries()) {
      if (!slot && !file) continue;
      if (!file) return fail();
      const taken = String(file?.taken || "");
      const age = dob
        ? Number(taken.slice(0, 4)) -
          Number(dob.slice(0, 4)) -
          Number(taken.slice(5) < dob.slice(5, 10))
        : 0;
      if (
        slot &&
        (!/^\d{4}-\d{2}-\d{2}$/.test(taken) ||
          !Number.isFinite(Date.parse(taken)) ||
          new Date(taken).toISOString().slice(0, 10) !== taken ||
          Date.parse(taken) > now ||
          age < 16 ||
          age > 116)
      )
        return fail(
          "Zkontroluj datum pořízení a datum narození. Věk musí být 16 až 116 let.",
        );
      if (
        typeof file?.data !== "string" ||
        file.data.length > 880000 ||
        !file.data.startsWith("/9j/") ||
        !/^[a-zA-Z0-9+/]+=*$/.test(file.data)
      )
        return fail("Zkontroluj fotky a věk.");
      const bytes = Uint8Array.from(atob(file.data), (ch) => ch.charCodeAt(0));
      if (slot && scope !== "draft") {
        changes.push(
          db
            .prepare(
              "INSERT INTO images(uploader_user_id,storage_path,public_url,taken_at,real_age_years,visibility) VALUES(?,?,'',?,?,'private')",
            )
            .bind(me, "inspiration/" + id + "/" + slot, taken, age),
        );
        changes.push(
          db
            .prepare(
              "INSERT INTO inspiration_media VALUES(?,?,(SELECT id FROM images WHERE storage_path=? AND uploader_user_id=? ORDER BY id DESC LIMIT 1),?,?)",
            )
            .bind(
              id,
              slot,
              "inspiration/" + id + "/" + slot,
              me,
              taken,
              bytes.buffer,
            ),
        );
      } else
        changes.push(
          db
            .prepare("INSERT INTO inspiration_media VALUES(?,?,NULL,?,?)")
            .bind(id, slot, taken, bytes.buffer),
        );
    }
    if (b.draft) {
      const draft = await find(me, b.draft);
      if (!draft || draft.owner !== me || draft.scope !== "draft")
        return missing();
      changes.push(
        db
          .prepare(
            "DELETE FROM inspiration WHERE id=? AND owner=? AND scope='draft'",
          )
          .bind(b.draft, me),
      );
    }
    await db.batch(changes);
    return json({ id });
  }
  if (typeof b.id !== "string") return fail();
  const row = await find(me, b.id);
  if (!row) return missing();
  if (b.action === "delete" && row.owner === me) {
    await db
      .prepare("DELETE FROM inspiration WHERE id=? AND owner=?")
      .bind(row.id, me)
      .run();
  } else if (
    b.action === "guess" &&
    row.owner !== me &&
    row.count &&
    !row.submitted
  ) {
    if (
      !validAnswers(b.guesses, row.count)
    )
      return fail("Otipuj všechny fotografie.");
    const reveal = now + (row.timing === "now" ? 0 : day * (await delay()));
    const result = await db
      .prepare(
        "INSERT OR IGNORE INTO inspiration_answers(article,viewer,guesses,submitted,reveal,origin,reminder) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        row.id,
        me,
        JSON.stringify(b.guesses),
        now,
        reveal,
        b.shared ? "shared" : "article",
        b.reminder && reveal > now ? 1 : 0,
      )
      .run();
    if (!result.meta.changes) return fail("Tip už je uložený.");
  } else if (["liked", "saved", "reported"].includes(b.action)) {
    const field = b.action;
    await db
      .prepare(
        `INSERT INTO inspiration_activity(article,viewer,${field}) VALUES(?,?,1) ON CONFLICT(article,viewer) DO UPDATE SET ${field}=${field === "reported" ? "1" : "1-" + field}`,
      )
      .bind(row.id, me)
      .run();
  } else if (
    b.action === "comment" &&
    typeof b.body === "string" &&
    b.body.trim() &&
    b.body.length <= 1200 &&
    (row.mode === "read" ||
      row.owner === me ||
      (row.reveal && row.reveal <= now))
  ) {
    await db
      .prepare(
        "INSERT INTO inspiration_comments(article,viewer,body,created) VALUES(?,?,?,?)",
      )
      .bind(row.id, me, b.body.trim(), now)
      .run();
  } else return fail();
  return json(true);
}
