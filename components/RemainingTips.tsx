/** Complete the authorized photos of one post without loading its hidden results. */
"use client";
import { useState } from "react";
import { createAgeGuess } from "@/lib/api/ageGuesses";
import { loadMyTipPostForImage, type MyTipPostGroup } from "@/lib/api/myTips";
export function RemainingTips({
  group,
  userId,
  delay,
  done,
}: {
  group: MyTipPostGroup;
  userId: string;
  delay: number;
  done: (g: MyTipPostGroup) => void;
}) {
  const ids = group.pendingIds ?? [];
  const [open, toggle] = useState(false),
    [values, set] = useState<Record<number, string>>({}),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [saved, mark] = useState<number | null>(null);
  async function submit(imageId: number) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      if (saved === null) {
        const age = Number(values[imageId]);
        if (!Number.isInteger(age) || age < 16 || age > 116)
          throw Error("Zadej věk od 16 do 116 let.");
        const r = await createAgeGuess({ imageId, guessedAge: age });
        if (!r.ok) throw Error(r.message);
        mark(imageId);
      }
      const fresh = await loadMyTipPostForImage({
        currentUserId: userId,
        imageId: group.photos[0].imageId,
        revealDelayDays: delay,
        postId: group.postId,
      });
      if (!fresh || fresh.postId !== group.postId)
        throw Error("Obnov stránku pro aktuální stav postu.");
      mark(null);
      done(fresh);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Stav se nepodařilo načíst.");
    } finally {
      wait(false);
    }
  }
  if (!ids.length)
    return (
      <p className="mt-2 text-sm text-slate-600">
        Zbývající fotky teď nejsou dostupné.
      </p>
    );
  return (
    <div className="my-3 rounded-xl bg-emerald-50 p-3">
      <button
        type="button"
        className="min-h-11 rounded-xl bg-[#a5f4aa] px-4 font-bold text-slate-950"
        aria-expanded={open}
        onClick={() => toggle(!open)}
      >
        {open ? "Skrýt zbývající fotky" : "Otipovat zbývající fotky"} (
        {ids.length}) {open ? "↑" : "↓"}
      </button>
      {open &&
        ids.map((id, i) => (
          <form
            key={id}
            className="mt-4 rounded-xl bg-white p-3"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(id);
            }}
          >
            <img
              src={"/api/cloudflare/media/" + id}
              loading="lazy"
              alt={"Zbývající fotka " + (i + 1)}
              className="mx-auto max-h-[65vh] max-w-full rounded-xl object-contain"
            />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              <label className="flex items-center gap-2 font-semibold">
                Věk
                <input
                  type="number"
                  inputMode="numeric"
                  min="16"
                  max="116"
                  required
                  className="min-h-11 w-20 rounded-lg border border-slate-400 px-2"
                  value={values[id] ?? ""}
                  disabled={busy || saved !== null}
                  onChange={(e) => set({ ...values, [id]: e.target.value })}
                />
              </label>
              <input
                aria-label="Odhad věku"
                className="min-h-11 min-w-24 flex-1 accent-emerald-700"
                type="range"
                min="16"
                max="116"
                disabled={busy || saved !== null}
                value={values[id] || 16}
                onChange={(e) => set({ ...values, [id]: e.target.value })}
              />
              <button
                className="min-h-11 rounded-xl bg-emerald-800 px-4 font-bold text-white disabled:opacity-50"
                disabled={busy || saved !== null}
              >
                Potvrdit tip ✓
              </button>
            </div>
          </form>
        ))}
      {error && (
        <p role="alert">
          {error}{" "}
          {saved !== null && (
            <button
              type="button"
              disabled={busy}
              className="font-bold underline"
              onClick={() => void submit(saved)}
            >
              Tip uložen, načíst stav znovu
            </button>
          )}
        </p>
      )}
    </div>
  );
}
