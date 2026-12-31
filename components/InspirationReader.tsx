/** Article view, guessing and discussion. Only receives server-authorized content. */
"use client";
import { useAuth } from "@/components/auth/AuthContext";
import { useEffect, useState, useRef } from "react";
import {
  call,
  endpoint,
  scopes,
  type Result,
  type Article,
} from "@/lib/inspiration";
function years(n: number) {
  return n + " " + (n === 1 ? "rok" : n >= 2 && n <= 4 ? "roky" : "let");
}
function MoreStories({ a }: { a: Article }) {
  const [links, setLinks] = useState<Article[]>([]);
  const topic = a.topics[0];
  useEffect(() => {
    let active = true;
    if (topic)
      void call<Result>("?topic=" + encodeURIComponent(topic))
        .then((r) => {
          if (active)
            setLinks(r.items.filter((x) => x.id !== a.id).slice(0, 3));
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [topic, a.id]);
  return links.length ? (
    <nav className="grid gap-3 border-t border-slate-300 pt-5">
      <h3 className="font-bold">Další příběhy · {topic}</h3>
      {links.map((x) => (
        <a key={x.id} href={"/inspirace?id=" + x.id}>
          {x.title} →
        </a>
      ))}
    </nav>
  ) : null;
}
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
  a: original,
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
  const { isDemoSession } = useAuth();
  const [preview, setPreview] = useState<Article>();
  const a =
    original.demoQuiz && preview?.id === original.id ? preview : original;
  const story = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (preview) {
      story.current?.focus({ preventScroll: true });
      story.current?.scrollIntoView({ block: "start" });
    }
  }, [preview]);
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
      if (action === "guess" && a.demoQuiz) {
        setPreview(
          await call<Article>("?preview=1", { id: a.id, guesses: answers }),
        );
        return;
      }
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
    <article data-mode={a.mode} className="storyCard space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <strong className="storyBadge">
          {
            { read: "Volné čtení", mask: "Skrývač", gate: "Nejdřív tipuj" }[
              a.mode
            ]
          }
        </strong>
        <time dateTime={new Date(a.created).toISOString()}>
          {new Date(a.created).toLocaleDateString("cs-CZ")}
        </time>{" "}
        · {a.minutes} min čtení
      </div>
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
            (a.alias && a.author === a.alias ? "🔒 " : "") + a.author
          )}
        </b>
        <span className="flex flex-wrap gap-2">
          {a.topics.map((t) => (
            <a key={t} href={"/inspirace?topic=" + encodeURIComponent(t)}>
              #{t}
            </a>
          ))}
        </span>
      </div>
      <h2 className="text-2xl font-bold leading-tight">
        <a href={href}>{a.title}</a>
      </h2>
      <p className="leading-relaxed">{a.intro}</p>
      {!a.open && (
        <div className="storyNotice">
          {a.mode === "mask" ? (
            <>Skrytá místa v textu ({a.locks}) odhalíš po otipování fotek. </>
          ) : (
            "Celý příběh odemkneš otipováním fotek. "
          )}
          {isDemoSession && !detail
            ? "V demu se po otipování ihned odhalí jen příběhy AI uživatelů."
            : a.demoQuiz
              ? "V demu se příběh odhalí hned. Tipy se neukládají."
              : isDemoSession
                ? null
                : a.reveal
                  ? "Tipy už máš uložené."
                  : a.timing === "now"
                    ? "Výsledek uvidíš hned po posledním tipu."
                    : "Výsledek uvidíš za " +
                      (days === 1
                        ? "1 den"
                        : days <= 4
                          ? days + " dny"
                          : days + " dní") +
                      " od odeslání tipů."}{" "}
          {detail && !a.reveal && <a href="#storyQuiz">Přejít k tipování ↓</a>}
        </div>
      )}
      {a.cover && (
        <img
          className="storyPhoto max-h-96"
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
            ? a.mode === "mask"
              ? "Číst se Skrývačem"
              : "Tipnout věk · " + a.count + " foto"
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
            <div
              ref={story}
              tabIndex={preview ? -1 : undefined}
              className="scroll-mt-40 whitespace-pre-wrap text-[17px] leading-8"
            >
              {a.fragments?.map((part, i) =>
                part.locked ? (
                  <a
                    className="storyBadge"
                    key={i}
                    href="#storyQuiz"
                    title="Skrytá část příběhu. Přejít k tipům."
                  >
                    {part.text}
                  </a>
                ) : (
                  part.text
                ),
              ) ?? (a.scope === "draft"
                ? a.body.replace(/\[\[([^|\]]+)(?:\|[^\]]*)?\]\]/g, "$1")
                : a.body)}
            </div>
          )}
          {a.linked && (
            <a href={"/my-tips?focusImage=" + a.linked}>
              Související odhalený příspěvek →
            </a>
          )}
          {a.count > 0 && (
            <section
              id="storyQuiz"
              className="scroll-mt-32 space-y-4 rounded-xl border border-emerald-500/30 p-4"
            >
              <h3 className="text-xl font-bold">
                {a.own
                  ? "Moje fotografie"
                  : a.guesses.length
                    ? "Moje tipy"
                    : "Na kolik let působím?"}
              </h3>
              {!a.open && !a.reveal && (!isDemoSession || a.demoQuiz) && (
                <p>
                  {a.demoQuiz ? (
                    "Otipuj všechny fotky a potvrď fajfkou. Výsledek se nezapočítá do AW."
                  ) : (
                    <>
                      Otipuj všechny fotky.{" "}
                      {a.timing === "now"
                        ? "Hned potom"
                        : days === 1
                          ? "Za jeden den"
                          : "Po uplynutí lhůty (" + days + " dní)"}{" "}
                      se dozvíš skutečný věk a odemkneš příběh. Tipy se
                      započítávají do AW.
                    </>
                  )}
                </p>
              )}
              {!member && !a.demoQuiz ? (
                isDemoSession ? (
                  <p>V demu můžeš tipovat jen u příběhů AI uživatelů.</p>
                ) : (
                  <div className="flex flex-wrap gap-4">
                    <a className="storyPrimary" href="/register">
                      Zaregistrovat se a tipovat
                    </a>
                    <a href="/login">Přihlásit se</a>
                  </div>
                )
              ) : (
                <>
                  {Array.from({ length: a.count }, (_, i) => (
                    <div key={i} className="space-y-3">
                      <img
                        alt={"Fotografie " + (i + 1)}
                        className="storyPhoto max-h-[60vh]"
                        src={photo(i + 1)}
                      />
                      {a.own || a.guesses.length ? (
                        <div
                          className="storyNotice flex flex-wrap justify-around gap-3"
                          role="status"
                        >
                          {!!a.guesses.length && (
                            <span>
                              Tvůj tip <b>{years(a.guesses[i])}</b>
                            </span>
                          )}
                          {!!a.ages[i] && (
                            <span>
                              Skutečný věk <b>{years(a.ages[i])}</b>
                            </span>
                          )}
                          {!!a.guesses.length && !!a.ages[i] && (
                            <strong>
                              {a.guesses[i] === a.ages[i]
                                ? "Přesný zásah!"
                                : "Rozdíl " +
                                  years(Math.abs(a.ages[i] - a.guesses[i]))}
                            </strong>
                          )}
                        </div>
                      ) : (
                        <div className="storyAge">
                          <label htmlFor={`story-age-${i}`}>Věk</label>
                          <input
                            id={`story-age-${i}`}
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
                        </div>
                      )}
                    </div>
                  ))}
                  {!a.own && !a.guesses.length && (
                    <>
                      {!a.demoQuiz && a.timing === "later" && (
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
                        type="button"
                        className="awConfirm ml-auto"
                        aria-busy={busy}
                        disabled={
                          busy ||
                          !Array.from(
                            { length: a.count },
                            (_, i) => answers[i],
                          ).every(
                            (n) => Number.isInteger(n) && n >= 16 && n <= 116,
                          )
                        }
                        aria-label="Potvrdit všechny tipy"
                        title="Potvrdit všechny tipy"
                        onClick={() => act("guess")}
                      />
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
          {!isDemoSession && !member && !a.count && (
            <a href="/register" className="storyPrimary">
              Přidej se a napiš svůj příběh →
            </a>
          )}
          <MoreStories a={a} />
          {error && <p role="status">{error}</p>}
        </>
      )}
    </article>
  );
}
