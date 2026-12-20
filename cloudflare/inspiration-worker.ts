/** Vinext HTTP handler plus opt-in article result reminders. */
import handler from "vinext/server/fetch-handler";
import { env as bindings } from "cloudflare:workers";
import { find } from "../lib/cloudflare/inspiration-db";
const env = bindings as typeof bindings & {
  RESEND_API_KEY?: string;
  RESEND_FROM_EMAIL?: string;
};
export default {
  fetch: handler.fetch,
  async scheduled() {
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
