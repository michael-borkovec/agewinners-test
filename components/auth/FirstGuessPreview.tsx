/**
 * Public preview of age guessing and a sample photo story.
 * The guess lives in this component and never reaches the account or scoring APIs.
 */
"use client";

import Link from "next/link";
import { useState } from "react";

const portraitAt32 = "/ukazka/hana-32.webp";
const portraitAt51 = "/ukazka/hana-51-v2.webp";

export default function FirstGuessPreview() {
  const [age, setAge] = useState("");
  const [guess, setGuess] = useState<number | null>(null);
  const [showStoryPrompt, setShowStoryPrompt] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const canGuess = /^\d+$/.test(age) && Number(age) >= 16 && Number(age) <= 116;

  return (
    <section id="tip-nanecisto" aria-labelledby="tip-nanecisto-title" className="scroll-mt-5 space-y-4">
      <div className="grid items-center gap-4 rounded-2xl border border-white/15 bg-white/8 p-4 [grid-template-columns:minmax(0,1fr)_minmax(0,1.6fr)] sm:gap-5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={portraitAt51} alt="Ukázkový portrét Hany" width={600} height={750} className="h-auto w-full rounded-xl" />
        <div className="min-w-0 space-y-3">
          <p className="text-xs font-medium text-white/75">Ukázková AI fotka</p>
          <h2 id="tip-nanecisto-title" className="text-lg font-bold leading-tight sm:text-xl">Na kolik let tipuješ Hanu?</h2>
          {guess === null ? (
            <form className="space-y-2" onSubmit={(event) => {
              event.preventDefault();
              if (!canGuess) return;
              setGuess(Number(age));
              setShowStoryPrompt(false);
            }}>
              <label className="block text-sm" htmlFor="preview-guess-age">Tvůj tip v letech</label>
              <input
                id="preview-guess-age" type="number" inputMode="numeric" min={16} max={116} step={1} required
                value={age} onChange={(event) => setAge(event.target.value)}
                className="block w-full max-w-28 rounded-lg border border-[#648477] bg-white px-3 py-2 text-base text-slate-950"
              />
              <button type="submit" disabled={!canGuess} className="min-h-11 rounded-lg bg-[#98f398] px-3 py-2 text-sm font-bold text-emerald-950 hover:bg-white disabled:opacity-65">
                Odhalit výsledek
              </button>
              <p className="text-xs text-white/70">Bez účtu. Tip se neukládá.</p>
            </form>
          ) : (
            <div className="space-y-3">
              <dl aria-live="polite" className="grid grid-cols-[1fr_auto] items-baseline gap-x-2 gap-y-1 text-sm">
                <dt>Tvůj tip</dt><dd className="font-bold">{guess}</dd>
                <dt>Skutečný věk</dt><dd className="font-bold">51</dd>
                <dt>Odhadovaný věk</dt><dd className="font-bold">47</dd>
              </dl>
              <p className="text-xs text-white/75">Odhadovaný věk ukazuje, na kolik let Hana působí podle ukázkových tipů.</p>
              <Link href="/register" className="inline-flex min-h-11 items-center rounded-lg bg-[#98f398] px-3 py-2 text-sm font-bold text-emerald-950 hover:bg-white">
                Vytvořit profil
              </Link>
            </div>
          )}
        </div>
      </div>
      <div id="ukazka-vyvoje" className="scroll-mt-5 rounded-xl border border-white/15 px-4">
        <button
          type="button"
          aria-controls="ukazka-vyvoje-obsah"
          aria-expanded={storyOpen}
          onClick={() => {
            if (guess === null) {
              setShowStoryPrompt(true);
              return;
            }
            setStoryOpen((open) => !open);
          }}
          className="flex min-h-11 w-full items-center gap-2 text-left text-sm font-semibold text-[#b4f6b4] hover:text-white"
        >
          <span aria-hidden="true">{storyOpen ? "▾" : "▸"}</span>
          Hanin příběh ve dvou fotkách
        </button>
        <div role="status">
          {showStoryPrompt && (
            <p className="pb-3 text-sm text-white/90">Nejdříve si tipni Hanin věk, pak se o Haně dozvíš více.</p>
          )}
        </div>
        <div id="ukazka-vyvoje-obsah" hidden={!storyOpen}>
          {storyOpen && (
            <div className="space-y-3 pb-4 text-sm text-white/85">
              <p>V mládí jsem hrála plážový volejbal. Ve dvaatřiceti jsem už většinu času dělila mezi práci v marketingu a rodinu. Chvíli pro sebe jsem si našla třeba u kávy po schůzce. Ta první fotka je právě z takového odpoledne.</p>
              <p>Po rozvodu jsem si začala hledat vlastní tempo. Vrátila jsem do života víc pohybu, tentokrát s jógou a pilates, a začala jsem zase víc cestovat. Když se dnes dívám na obě fotky, vybaví se mi hlavně to, kolik času jsem si tehdy nechávala pro sebe a kolik si ho dopřávám dnes.</p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  { src: portraitAt32, age: 32, estimatedAge: 34, caption: "V kavárně po práci" },
                  { src: portraitAt51, age: 51, estimatedAge: 47, caption: "Současný portrét" },
                ].map((photo) => (
                  <figure key={photo.src} className="min-w-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={photo.src} alt={photo.caption} width={600} height={750} loading="lazy" className="h-auto w-full rounded-lg" />
                    <figcaption className="mt-2 space-y-0.5 text-xs">
                      <p className="font-semibold">{photo.caption}</p>
                      <p>Skutečný věk {photo.age}</p>
                      <p>Odhadovaný věk {photo.estimatedAge}</p>
                    </figcaption>
                  </figure>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
