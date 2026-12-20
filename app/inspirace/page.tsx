/** Public and member Inspiration feed with topic and reading filters. */
"use client";
import ContextHelp from "@/components/help/ContextHelp";
import { useEffect, useState } from "react";
import { call, topics, type Result } from "@/lib/inspiration";
import InspirationReader from "@/components/InspirationReader";
import InspirationEditor from "@/components/InspirationEditor";
import "./stories.css";
const tabs = {
  all: "Nejnovější",
  network: "Moje síť",
  saved: "Uložené",
  mine: "Moje články",
  quiz: "S tipováním",
  locks: "Skrývač",
  tips: "Tipy z článků",
  publicTips: "Tipy z veřejných článků",
  waiting: "Čekající",
  revealed: "Odhalené",
};
export default function Inspiration() {
  const [query, setQuery] = useState<string | null>(null),
    [result, setResult] = useState<Result>(),
    [writing, setWriting] = useState(false),
    [error, setError] = useState(""),
    [rev, setRev] = useState(0);
  useEffect(() => {
    const safe = new URLSearchParams(location.search);
    for (const key of ["photo", "counts", "posts", "related"]) safe.delete(key);
    setQuery("?" + safe);
  }, []);
  useEffect(() => {
    if (query === null) return;
    let active = true;
    call<Result>(query)
      .then((r) => {
        if (!active) return;
        const id = new URLSearchParams(query).get("id");

        if (id && new URLSearchParams(query).has("share"))
          sessionStorage.setItem("aw.shared", id);
        if (
          r.member &&
          !id &&
          new URLSearchParams(query).has("post") &&
          rev === 0
        )
          setWriting(true);
        setResult(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [query, rev]);
  useEffect(() => {
    const timer = setInterval(() => setRev((n) => n + 1), 60000);
    return () => clearInterval(timer);
  }, []);
  const params = new URLSearchParams(query || ""),
    id = params.get("id"),
    tab = params.get("tab") || "all",
    page = Number(params.get("page") || 0);
  function change(key: string, value: string) {
    params.set(key, value);
    if (key !== "page") params.delete("page");
    history.replaceState(null, "", "?" + params);
    setQuery("?" + params);
    setError("");
    setResult(undefined);
  }
  return (
    <div
      onClickCapture={(e) => {
        if (
          id &&
          !result?.member &&
          (e.target as Element).closest('a[href="/register"],a[href="/login"]')
        ) {
          const data = JSON.stringify([id, Date.now()]);
          sessionStorage.setItem("aw.story", data);
          localStorage.setItem("aw.story", data);
        }
      }}
      className="story space-y-5 mx-auto max-w-3xl p-3"
    >
      <div className="storyHeading flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <h1 className="text-2xl font-bold">
            <a href="/inspirace">
              {id || params.has("author") ? "← " : ""}Inspirace
            </a>
          </h1>
          {!writing && <ContextHelp topic={id ? "reading" : "articles"} />}
        </div>
        {result?.member && !id && !writing && (
          <button className="storyPrimary" onClick={() => setWriting(true)}>
            ＋ Napsat
          </button>
        )}
        {result && !result.member && (
          <a href="/login">AgeWinners · Přihlásit se</a>
        )}
      </div>
      <div id="storyConsent" className="empty:hidden" />
      {writing ? (
        <InspirationEditor
          draft={id ? result?.items[0] : undefined}
          close={() => setWriting(false)}
        />
      ) : (
        <>
          {!id && (
            <section className="storyCard space-y-4">
              {params.has("author") && (
                <a href="/inspirace">
                  Články vybraného autora · Zrušit filtr ×
                </a>
              )}
              <div className="flex flex-wrap gap-3">
                {Object.entries(tabs)
                  .filter(
                    ([v]) =>
                      result?.member || ["all", "quiz", "locks"].includes(v),
                  )
                  .map(([v, t]) => (
                    <button
                      key={v}
                      aria-pressed={tab === v}
                      onClick={() => change("tab", v)}
                    >
                      {t}
                    </button>
                  ))}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <select
                  aria-label="Téma"
                  value={params.get("topic") || ""}
                  onChange={(e) => change("topic", e.target.value)}
                >
                  <option value="">Všechna témata</option>
                  {topics.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    change("q", String(new FormData(e.currentTarget).get("q")));
                  }}
                >
                  <input
                    type="search"
                    key={query}
                    name="q"
                    list="storyTopics"
                    aria-label="Hledat v Inspiraci"
                    placeholder="Článek, autor nebo téma"
                    defaultValue={params.get("q") || ""}
                  />
                  <datalist id="storyTopics">
                    {topics.map((t) => (
                      <option key={t} value={t} />
                    ))}
                  </datalist>
                  <button className="mt-2" type="submit">
                    Hledat
                  </button>
                  {params.get("q") && (
                    <button
                      type="button"
                      className="ml-4"
                      onClick={() => change("q", "")}
                    >
                      Zrušit ×
                    </button>
                  )}
                </form>
              </div>
            </section>
          )}
          {error && <p role="alert">{error}</p>}
          {!result && !error && <p>Načítám…</p>}
          {result?.items.length === 0 && <p>Zatím tu žádné příběhy nejsou.</p>}
          {result?.items.map((a) => (
            <InspirationReader
              key={a.id}
              a={a}
              days={result.days}
              detail={!!id}
              member={result.member}
              refresh={() => setRev((n) => n + 1)}
              edit={() => setWriting(true)}
            />
          ))}
          {page > 0 && (
            <button onClick={() => change("page", String(page - 1))}>
              ← Předchozí
            </button>
          )}{" "}
          {result?.more && (
            <button onClick={() => change("page", String(page + 1))}>
              Další →
            </button>
          )}
        </>
      )}
    </div>
  );
}
