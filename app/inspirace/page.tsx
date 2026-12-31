/** Public and member Inspiration feed with topic and reading filters. */
"use client";
import { useAuth } from "@/components/auth/AuthContext";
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
const primaryViews = ["all", "network", "saved", "mine"];
const publicViews = ["all", "quiz", "locks"];
function ArticleViews({member,tab,select}: {
  member: boolean;
  tab: string;
  select: (value: string) => void;
}) {
  const primary = member ? primaryViews : publicViews;
  return (
    <nav className="storyViews" aria-label="Pohledy Inspirace">
      {Object.entries(tabs).filter(([v]) => primary.includes(v)).map(([v, t]) => (
        <button key={v} type="button" aria-pressed={tab === v} onClick={() => select(v)}>{t}</button>
      ))}
      {member && (
        <select aria-label="Další pohledy" className="storyMore"
          value={primary.includes(tab) ? "" : tab}
          onChange={e => select(e.target.value)}>
          <option value="" disabled>Další</option>
          {Object.entries(tabs).filter(([v]) => !primary.includes(v)).map(([v,t]) => (
            <option value={v} key={v}>{t}</option>
          ))}
        </select>
      )}
      <select aria-label="Pohled Inspirace" className="storyCompact" value={tab} onChange={e=>select(e.target.value)}>
        {Object.entries(tabs).filter(([v]) => member || publicViews.includes(v)).map(([v,t]) => (
          <option value={v} key={v}>{t}</option>
        ))}
      </select>
    </nav>
  );
}

export default function Inspiration() {
  const [query, setQuery] = useState<string | null>(null),
    [result, setResult] = useState<Result>(),
    [topicsOpen, setTopicsOpen] = useState(false),
    [writing, setWriting] = useState(false),
    [error, setError] = useState(""),
    [rev, setRev] = useState(0);
  const {isDemoSession} = useAuth();
  const [member, setMember] = useState(false);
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

        if (rev === 0 && id && new URLSearchParams(query).has("edit") &&
            r.items[0]?.own && r.items[0]?.scope === "draft")
          setWriting(true);
        if (id && new URLSearchParams(query).has("share"))
          sessionStorage.setItem("aw.shared", id);
        if (
          r.member &&
          !id &&
          new URLSearchParams(query).has("post") &&
          rev === 0
        )
          setWriting(true);
        setMember(r.member);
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
    if (writing) return;
    const update = () => {
      if (!document.hidden) setRev((n) => n + 1);
    };
    const timer = setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [writing]);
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
      className="story space-y-4 w-full sm:px-4"
    >
      <div className="storyHeading aw-section-heading flex items-center justify-between gap-3 rounded-2xl bg-gradient-to-br from-[#e8fbe8] via-white to-white p-4 shadow-[0_12px_30px_rgba(50,205,50,0.10)] flex-wrap">
        <div className="flex min-w-0 items-center gap-2">
          <img src="/icons/nav/inspirace.svg" alt="" className="h-[2.1em] w-[2.1em] shrink-0" />
          <h1 className="aw-section-name text-[1.46rem] font-semibold leading-tight">
            <a href="/inspirace">
              {id || params.has("author") ? "← " : ""}Inspirace
            </a>
          </h1>
          {!writing && <ContextHelp topic={id ? "reading" : "articles"} />}
        </div>
        {member && !id && !writing && (
          <button className="storyPrimary" onClick={() => setWriting(true)}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d="M4 16 17 3a1.4 1.4 0 0 1 2 0l2 2a1.4 1.4 0 0 1 0 2L8 20l-5 1Z M14 6l4 4" /></svg> Napsat
          </button>
        )}
        {result && !result.member && !isDemoSession && (
          <a href="/login">AgeWinners · Přihlásit se</a>
        )}
      </div>
      {writing ? (
        <InspirationEditor
          draft={id ? result?.items[0] : undefined}
          close={() => setWriting(false)}
        />
      ) : (
        <>
          {!id && (
            <section className="storyTools" aria-label="Výběr článků">
              {params.has("author") && (
                <a href="/inspirace">
                  Články vybraného autora · Zrušit filtr ×
                </a>
              )}
              <ArticleViews member={member} tab={tab} select={value => change("tab",value)} />
              <div className="storySearch">
                <button type="button" className="flex min-h-11 items-center gap-2 font-semibold md:hidden" aria-expanded={topicsOpen} aria-controls="aw-topics" onClick={()=>setTopicsOpen(!topicsOpen)}><img alt="" width="20" src={params.get("topic") ? "/icons/action/filter-full.svg" : "/icons/action/filter-empty.svg"}/>{params.get("topic") || "Filtrovat podle tématu"}</button>
                <select id="aw-topics" className={topicsOpen ? "" : "max-md:!hidden"}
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
                    type="text" inputMode="search"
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
                  <button className="storyFind" aria-label="Hledat" title="Hledat" type="submit">
                    <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
                  </button>
                  {params.get("q") && (
                    <button
                      type="button"
                      className="storyReset" aria-label="Zrušit hledání" title="Zrušit hledání"
                      onClick={() => change("q", "")}
                    >
                      ×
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
              edit={() => {
                if (id) setWriting(true);
                else location.assign("/inspirace?id=" + encodeURIComponent(a.id) + "&edit=1");
              }}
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
