/** Vinext HTTP handler plus opt-in article result reminders. */
import {syncLevels} from "../lib/cloudflare/levels";
import handler from "vinext/server/fetch-handler";
import { env as bindings } from "cloudflare:workers";
import { find, present } from "../lib/cloudflare/inspiration-db";
const env = bindings as typeof bindings & {
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
};
export default {
  async fetch(...args: Parameters<typeof handler.fetch>) {
    const response = await handler.fetch(...args);
    const request = args[0],
      url = new URL(request.url),
      id = url.searchParams.get("id");
    if (
      request.method !== "GET" ||
      url.pathname !== "/inspirace" ||
      !id ||
      !response.headers.get("content-type")?.includes("text/html")
    )
      return response;
    const row = await find("", id);
    if (!row) {
      const result = new Response(response.body, response);
      result.headers.set("X-Robots-Tag", "noindex");
      return result;
    }
    const a = await present(row, "", true);
    const escape = (s: string) =>
      s
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;");
    const title = escape(a.title) + " · AgeWinners",
      desc = escape(a.intro),
      base = "https://agewinners.cz",
      key = encodeURIComponent(a.id);
    const canonical = base + "/inspirace?id=" + key,
      image =
        base +
        (a.cover
          ? "/api/cloudflare/inspiration?id=" + key + "&amp;photo=0"
          : "/Logo.png");
    const writer = new HTMLRewriter();
    for (const selector of [
      "title",
      'meta[name="description"]',
      'meta[property^="og:"]',
      'link[rel="canonical"]',
    ]) {
      writer.on(selector, {
        element(el) {
          el.remove();
        },
      });
    }
    return writer
      .on("head", {
        element(el) {
          el.append(
            `<title>${title}</title><meta name="description" content="${desc}"><link rel="canonical" href="${canonical}"><meta property="og:type" content="article"><meta property="og:url" content="${canonical}"><meta property="og:title" content="${title}"><meta property="og:description" content="${desc}"><meta property="og:image" content="${image}"><meta name="twitter:card" content="summary_large_image">`,
            { html: true },
          );
        },
      })
      .on("body", {
        element(el) {
          el.append(
            `<noscript><article><h1>${escape(a.title)}</h1><p>${desc}</p><p>${escape(a.body)}</p></article></noscript>`,
            { html: true },
          );
        },
      })
      .transform(response);
  },
  async scheduled() {
    await syncLevels(env.DB);
    if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) return;
    const rows = await env.DB.prepare(
      `SELECT g.article,g.viewer,u.email FROM inspiration_answers g
 JOIN auth_users u ON u.id=g.viewer AND u.email_verified=1
 JOIN user_profiles p ON p.user_id=u.id AND p.account_status='active'
 WHERE g.reminder=1 AND g.reveal<=? ORDER BY g.reveal LIMIT 20`,
    )
      .bind(Date.now())
      .all<{ article: string; viewer: string; email: string }>();
    for (const { article, viewer, email } of rows.results) {
      if (await find(viewer, article)) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: "Bearer " + env.RESEND_API_KEY,
            "Content-Type": "application/json",
            "Idempotency-Key": "inspiration-" + article + "-" + viewer,
          },
          body: JSON.stringify({
            from: env.RESEND_FROM_EMAIL,
            to: [email],
            subject: "Tvůj výsledek v AgeWinners je připravený",
            text:
              "Na tvoje přání připomínáme odhalení příběhu. Výsledek najdeš po přihlášení na https://agewinners.cz/inspirace?id=" +
              article,
          }),
        });
        if (!res.ok) continue;
      }
      await env.DB.prepare(
        "UPDATE inspiration_answers SET reminder=0 WHERE article=? AND viewer=?",
      )
        .bind(article, viewer)
        .run();
    }
  },
};
