/** Interactive Hana story. Only the authenticated demo endpoint supplies the scenes. */
"use client";
import { useEffect, useRef, useState } from "react";
import "./demo-guide.css";

type Story = { scenes: string[][]; portraits: string[] };
const choices: Record<number, string[][]> = {
  4: [
    [
      "Portrét v 51",
      "Správně. Pro dnešní skóre se posuzují fotky pořízené v posledních pěti letech.",
    ],
    [
      "Kavárna ve 32",
      "Od této fotky uplynulo 19 let. Do dnešního pětiletého období už nespadá.",
    ],
  ],
  6: [
    ["Všichni", "To je širší publikum, než si Hana přeje."],
    ["Kontakty", "Přesně. Fotku uvidí lidé, se kterými je Hana propojená."],
    ["Soukromé", "Tak by ji neviděli ani její známí."],
  ],
  7: [
    ["45 let", "To byl odhad na fotce. Připočti čtyři roky od focení."],
    [
      "49 let",
      "Přesně. Na fotce působím o dva roky mladší. Dnes tedy 51 − 2 = 49.",
    ],
    ["51 let", "To je dnešní skutečný věk. Tipující mi ale dva roky ubrali."],
  ],
  8: [
    [
      "AW věk v čase",
      "Tady uvidíš, jak se mění celkový odhad. Sleduj delší období.",
    ],
    [
      "Po fotkách",
      "Porovnej jednotlivé snímky. Všímej si také počtu tipů u každého z nich.",
    ],
  ],
  10: [
    ["Volné čtení", "Celý příběh si přečteš rovnou."],
    ["Nejdřív tipuj", "Otipuj všechny fotky. V demu se příběh AI autora otevře hned po potvrzení."],
    [
      "Skrývač",
      "V demu se skryté pasáže příběhu AI autora doplní hned po potvrzení všech tipů.",
    ],
  ],
  14: [
    ["Počkám do zítřka", "Samotné čekání odpočet nespustí. Zbývá jedna fotka."],
    [
      "Doplním třetí tip",
      "Správně! V části Moje tipy otevři zbývající fotku. Po potvrzení začne odpočet pro celý post.",
    ],
  ],
};
const info: Record<number, string> = {
  2: "AgeStarter 72 h · AgePlayer 48 h · AgeLeader 24 h",
  5: "Název postu může být třeba „První ráno u moře“. Věk v názvu by ostatním napověděl.",
  13: "V části Můj vývoj → Power Score → Cesta k titulu AgeWinner najdeš všechny podmínky, včetně minima 15 započítaných fotek a vlastní věkové hranice.",
};

export default function DemoGuide({ onExit }: { onExit: () => void }) {
  const [story, setStory] = useState<Story>();
  const [error, setError] = useState(false);
  const [i, step] = useState(0);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [values, setValues] = useState<Record<number, number>>({
    0: 45,
    1: 35,
    12: 75,
  });
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/cloudflare/demo?guide=1", {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (res) => {
        if (res.status === 401) {
          window.location.reload();
          return;
        }
        if (!res.ok) throw Error();
        const data: Story = await res.json();
        if (!data.scenes?.length) throw Error();
        if (!controller.signal.aborted) setStory(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    if (story) {
      title.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }, [i, story]);
  if (!story)
    return (
      <div className="mt-8 text-center" role="status">
        {error ? "Průvodce se nepodařilo načíst." : "Načítám průvodce…"}{" "}
        <button className="underline" onClick={onExit}>
          Přejít na výběr profilu
        </button>
      </div>
    );
  const { scenes, portraits } = story;
  const [icon, name, pic, say, heading, copy, next] = scenes[i];
  const last = i === scenes.length - 1;
  const score = values[12];
  function advance() {
    if (i < 2) setAnswers({ ...answers, [i]: values[i] });
    if (last) onExit();
    else step(i + 1);
  }
  return (
    <div
      className="aw-tour"
      onKeyDown={(e) => {
        if (
          dialog.current?.open ||
          e.target instanceof HTMLInputElement ||
          e.altKey ||
          e.ctrlKey ||
          e.metaKey
        )
          return;
        if (e.key === "ArrowLeft" && i > 0) step(i - 1);
        if (e.key === "ArrowRight" && !last) advance();
      }}
    >
      <div className="tour-row">
        <button onClick={() => dialog.current?.showModal()}>☰ Kapitoly</button>
        <button onClick={onExit}>Přeskočit průvodce →</button>
      </div>
      <article className="aw-entry-card">
        <figure>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={portraits[pic.charCodeAt(0) - 97]} alt="AI Hana" />
          <b>{say}</b>
        </figure>
        <section>
          <div className="tour-row">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={"/icons/nav/" + icon + ".svg"}
              width={28}
              height={28}
              alt=""
            />
            <strong>{name}</strong>
            <span>
              {i + 1} / {scenes.length}
            </span>
          </div>
          <progress aria-label="Postup" value={i + 1} max={scenes.length} />
          <h1 ref={title} tabIndex={-1}>
            {heading}
          </h1>
          <p>{copy}</p>
          <aside>
            {(i < 2 || i === 12) && (
              <label>
                {i === 12 ? "Ukázkové Power Score" : "Tvůj tip v letech"}{" "}
                <strong>{values[i]}</strong>
                <input
                  type="range"
                  min={i === 12 ? 0 : 16}
                  max={i === 12 ? 160 : 116}
                  value={values[i]}
                  onChange={(e) => {
                    setValues({ ...values, [i]: Number(e.target.value) });
                    if (i < 2) {
                      const updated = { ...answers };
                      delete updated[i];
                      setAnswers(updated);
                    }
                  }}
                />
              </label>
            )}
            {info[i]}
            {i === 3 &&
              [51, 32].map((age, k) => {
                const diff = answers[k] - age;
                return (
                  <div className="tour-row" key={age}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img width={42} alt="" src={portraits[k]} />
                    <span>
                      {answers[k] === undefined
                        ? "Bez tipu"
                        : "Tip " + answers[k]}{" "}
                      · věk {age}
                    </span>
                    <strong>
                      {Number.isNaN(diff)
                        ? ""
                        : diff === 0
                          ? "Přesně!"
                          : diff > 0
                            ? "+" + diff
                            : diff}
                    </strong>
                  </div>
                );
              })}
            {i === 9 &&
              (answers[0] && answers[1]
                ? "Průměrná absolutní odchylka tvých dvou tipů v ukázce (v letech): " +
                  (
                    (Math.abs(answers[0] - 51) + Math.abs(answers[1] - 32)) /
                    2
                  ).toLocaleString("cs-CZ")
                : "Pro výpočet si zkus oba tipy v prvních dvou kapitolách.")}
            {i === 12 &&
              (score < 75
                ? "AgeStarter · 72 hodin. Do AgePlayer zbývá " +
                  (75 - score) +
                  "."
                : score < 135
                  ? "AgePlayer · 48 hodin. Do AgeLeader zbývá " +
                    (135 - score) +
                    "."
                  : "AgeLeader · 24 hodin. Už běžící odpočet se nezmění.")}
            {choices[i]?.map(([text], k) => (
              <button
                key={text}
                aria-pressed={answers[i] === k}
                onClick={() => setAnswers({ ...answers, [i]: k })}
              >
                {text}
              </button>
            ))}
            {choices[i] && (
              <div aria-live="polite">{choices[i][answers[i]]?.[1]}</div>
            )}
          </aside>
          <div className="tour-row tour-actions">
            <button disabled={!i} onClick={() => step(i - 1)}>
              ← Zpět
            </button>
            <button className="aw-entry-primary" onClick={advance}>
              {next}
            </button>
          </div>
        </section>
      </article>
      <p className="text-center text-sm">
        AI Hana · Ukázkové výsledky · Tvoje tipy se nikam neposílají.
      </p>
      <dialog ref={dialog} aria-label="Kapitoly">
        <button onClick={() => dialog.current?.close()}>Zavřít ×</button>
        {scenes.map((scene, n) => (
          <button
            key={scene[1]}
            aria-current={i === n ? "step" : undefined}
            onClick={() => {
              dialog.current?.close();
              step(n);
            }}
          >
            {n + 1}. {scene[1]}
          </button>
        ))}
      </dialog>
    </div>
  );
}
