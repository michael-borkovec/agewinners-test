/** Article view, guessing and discussion. Only receives server-authorized content. */
"use client";
import { useState } from "react";
import { call, endpoint, scopes, type Article } from "@/lib/inspiration";
export function remaining(reveal: number) {
  const minutes = Math.ceil((reveal - Date.now()) / 60000);
  return minutes > 0
    ? "Odhalení za " +
        Math.floor(minutes / 1440) +
        " d " +
        Math.floor((minutes / 60) % 24) +
        " h " +
        (minutes % 60) +
        " min"
    : "Odhaleno";
}
export default function InspirationReader({
  a,
  member,
  detail,
  refresh,
  edit,
  days,
}: {
  a: Article;
  member: boolean;
  detail: boolean;
  refresh: () => void;
  edit: () => void;
  days: number;
}) {
  const [answers, setAnswers] = useState<number[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [comment, setComment] = useState(""),
    [mail, setMail] = useState(false);
  const href = "/inspirace?id=" + a.id;
  const photo = (slot: number) => endpoint + "?id=" + a.id + "&photo=" + slot;
  async function act(action: string) {
    setBusy(true);
    setError("");
    try {
      await call("", {
        action,
        id: a.id,
        body: comment,
        guesses: answers,
        shared: sessionStorage.getItem("aw.shared") === a.id,
        reminder: mail,
      });
      if (action === "delete") {
        location.assign("/inspirace");
        return;
      }
      if (action === "comment") setComment("");
      if (action === "reported") setError("Děkujeme za nahlášení.");
      refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="storyCard space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <b>
          {a.profile ? (
            <a
              className="inline-flex items-center gap-2"
              href={"/users/" + a.profile}
            >
              <img
                alt=""
                className="size-8 rounded-full object-cover"
                src={"/api/cloudflare/avatars/" + a.profile}
                onError={(e) => {
                  e.currentTarget.hidden = true;
                }}
              />
              {a.author}
            </a>
          ) : (
            "🔒 " + a.author
          )}
        </b>
        <span>{a.topics.join(" · ")}</span>
      </div>
      <h2 className="text-2xl font-bold leading-tight">
        <a href={href}>{a.title}</a>
      </h2>
      <p className="leading-relaxed">{a.intro}</p>
      {a.cover && (
        <img
          className="max-h-96 w-full rounded-xl object-contain"
          src={photo(0)}
          alt="Úvodní fotografie"
        />
      )}
      {a.own && (
        <p>
          {scopes[a.scope]}{" "}
          {a.scope === "draft" && (
            <button onClick={edit}>Pokračovat v psaní</button>
          )}
        </p>
      )}
      {a.reveal && (
        <p className="font-semibold">
          {remaining(a.reveal)} · {new Date(a.reveal).toLocaleString("cs-CZ")}
        </p>
      )}
      {!detail ? (
        <a className="storyPrimary" href={href}>
          {a.count && !a.open && !a.reveal
            ? "Tipnout věk · " + a.count + " foto"
            : "Číst příběh"}{" "}
          →
        </a>
      ) : (
        <>
          {a.profile && (
            <a
              className="block text-sm"
              href={"/inspirace?author=" + a.profile}
            >
              Další články autora →
            </a>
          )}
          {a.body && (
            <div className="whitespace-pre-wrap text-[17px] leading-8">
              {a.body}
            </div>
          )}
          {a.linked && (
            <a href={"/my-tips?focusImage=" + a.linked}>
              Související odhalený příspěvek →
            </a>
          )}
          {a.count > 0 && (
            <section className="space-y-4 rounded-xl border border-emerald-500/30 p-4">
              <h3 className="text-xl font-bold">
                {a.own
                  ? "Moje fotografie"
                  : a.guesses.length
                    ? "Moje tipy"
                    : "Na kolik let působím?"}
              </h3>
              {!a.open && !a.reveal && (
                <p>
                  Otipuj všechny fotky.{" "}
                  {a.timing === "now"
                    ? "Hned potom"
                    : days === 1
                      ? "Za jeden den"
                      : "Po uplynutí lhůty (" + days + " dní)"}{" "}
                  se dozvíš skutečný věk a odemkneš příběh. Tipy se započítávají
                  do AW.
                </p>
              )}
              {!member ? (
                <div className="flex flex-wrap gap-4">
                  <a className="storyPrimary" href="/register">
                    Zaregistrovat se a tipovat
                  </a>
                  <a href="/login">Přihlásit se</a>
                </div>
              ) : (
                <>
                  {Array.from({ length: a.count }, (_, i) => (
                    <div key={i} className="space-y-3">
                      <img
                        alt={"Fotografie " + (i + 1)}
                        className="mx-auto max-h-[60vh] rounded-xl object-contain"
                        src={photo(i + 1)}
                      />
                      {a.own || a.guesses.length ? (
                        <p>
                          {a.guesses.length
                            ? "Tvůj tip " + a.guesses[i] + " let. "
                            : ""}
                          {a.ages[i] && "Skutečný věk " + a.ages[i] + " let."}{" "}
                          {a.guesses.length > 0 &&
                            a.ages[i] &&
                            "Odchylka " +
                              Math.abs(a.ages[i] - a.guesses[i]) +
                              " let."}
                        </p>
                      ) : (
                        <label className="flex items-center gap-3">
                          Věk
                          <input
                            type="number"
                            min={16}
                            max={116}
                            value={answers[i] || ""}
                            onChange={(e) => {
                              const n = [...answers];
                              n[i] = +e.target.value;
                              setAnswers(n);
                            }}
                          />
                          <input
                            aria-label="Odhad věku"
                            type="range"
                            min={16}
                            max={116}
                            value={answers[i] || 16}
                            onChange={(e) => {
                              const n = [...answers];
                              n[i] = +e.target.value;
                              setAnswers(n);
                            }}
                          />
                        </label>
                      )}
                    </div>
                  ))}
                  {!a.own && !a.guesses.length && (
                    <>
                      {a.timing === "later" && (
                        <label>
                          <input
                            type="checkbox"
                            checked={mail}
                            onChange={(e) => setMail(e.target.checked)}
                          />{" "}
                          Připomenout odhalení e-mailem
                        </label>
                      )}
                      <button
                        disabled={busy}
                        className="storyPrimary"
                        onClick={() => act("guess")}
                      >
                        Potvrdit všechny tipy
                      </button>
                    </>
                  )}
                  {!!a.guesses.length && (
                    <a className="storyPrimary" href="/">
                      Pokračovat v Tipování →
                    </a>
                  )}
                </>
              )}
            </section>
          )}
          <div className="flex flex-wrap gap-4 text-sm">
            {member && (
              <>
                <button disabled={busy} onClick={() => act("liked")}>
                  {a.liked ? "♥" : "♡"} {a.likes}
                </button>
                <button disabled={busy} onClick={() => act("saved")}>
                  {a.saved ? "Odebrat z uložených" : "Uložit"}
                </button>
                {a.own ? (
                  <button
                    onClick={() =>
                      confirm("Smazat článek i jeho fotografie a tipy?") &&
                      act("delete")
                    }
                  >
                    Smazat
                  </button>
                ) : (
                  <button onClick={() => act("reported")}>Nahlásit</button>
                )}
              </>
            )}
            {a.scope === "public" && (
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(
                    location.origin + href + "&share=1",
                  );
                  setError("Odkaz zkopírován.");
                }}
              >
                Sdílet odkaz
              </button>
            )}
          </div>
          {member && a.open && a.scope !== "draft" && (
            <>
              <h3 className="font-bold">Diskuze</h3>
              <textarea
                placeholder="Přidat komentář"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                maxLength={1200}
              />
              <button
                disabled={busy || !comment.trim()}
                onClick={() => act("comment")}
              >
                Odeslat
              </button>
              {a.comments.map((x, i) => (
                <p key={i}>
                  <b>{x.name}</b> {x.body}
                </p>
              ))}
            </>
          )}
          {error && <p role="status">{error}</p>}
        </>
      )}
    </article>
  );
}
