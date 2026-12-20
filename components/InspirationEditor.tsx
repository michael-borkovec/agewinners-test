/** Article authoring, hidden passages and metadata-free JPEG uploads. */
"use client";
import ContextHelp from "@/components/help/ContextHelp";
import { useEffect, useRef, useState } from "react";
import {
  call,
  endpoint,
  topics,
  modes,
  masked,
  scopes,
  type Article,
} from "@/lib/inspiration";
async function jpeg(file: Blob) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  const scale = Math.min(1, 1280 / Math.max(image.width, image.height));
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  canvas.getContext("2d")!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL("image/jpeg", 0.79).split(",")[1];
}
export default function InspirationEditor({
  draft,
  close,
}: {
  draft?: Article;
  close: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [body, setBody] = useState(draft?.body || ""),
    [mode, setMode] = useState(draft?.mode || "read"),
    [scope, setScope] = useState<keyof typeof scopes>("members"),
    [pics, setPics] = useState<File[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [posts, setPosts] = useState<{ id: number; title: string }[]>([]),
    [linked, setLinked] = useState(0);
  useEffect(() => {
    void call<typeof posts>("?posts")
      .then((rows) => {
        setPosts(rows);
        const post = Number(new URLSearchParams(location.search).get("post"));
        if (!draft && post) {
          if (rows.some((p) => Number(p.id) === post)) setLinked(post);
          else
            setError(
              "Post nelze propojit. Vyber dostupný veřejný post mimo album.",
            );
        }
      })
      .catch(() => setPosts([]));
  }, []);
  const quiz = mode !== "read",
    count = quiz ? pics.length || draft?.count || 0 : 0;
  function hide() {
    const el = ref.current!;
    const selected = body.slice(el.selectionStart, el.selectionEnd);
    if (!selected || /[\[\]|]/.test(selected)) {
      setError("Označ v textu slova, která chceš skrýt.");
      return;
    }
    const replacement = prompt(
      "Náhradní text před odhalením (prázdné pole zobrazí zámek)",
      "",
    );
    if (replacement === null) return;
    setBody(
      body.slice(0, el.selectionStart) +
        "[[" +
        selected +
        (replacement ? "|" + replacement : "") +
        "]]" +
        body.slice(el.selectionEnd),
    );
    setError("");
  }
  return (
    <form
      className="storyCard space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const save = (e.nativeEvent as SubmitEvent).submitter?.id === "draft";
        setBusy(true);
        setError("");
        try {
          const cover = form.get("cover") as File;
          const old = async (slot: number) => {
            const r = await fetch(
              endpoint + "?id=" + draft?.id + "&photo=" + slot,
            );
            if (!r.ok) throw Error("Fotku nelze načíst.");
            return r.blob();
          };
          const photos = [];
          for (let i = 0; i < count; i++)
            photos.push({
              taken: form.get("date" + i),
              data: await jpeg(pics[i] || (await old(i + 1))),
            });
          const result = await call<{ id: string }>("", {
            action: "create",
            draft: draft?.id,
            title: form.get("title"),
            intro: form.get("intro"),
            body,
            topics: form.getAll("topic"),
            mode,
            scope: save ? "draft" : scope,
            linked,
            alias: form.get("alias") || "",
            timing: save ? "later" : form.get("timing") || "later",
            photos,
            cover:
              cover.size || draft?.cover
                ? { data: await jpeg(cover.size ? cover : await old(0)) }
                : null,
          });
          location.assign("/inspirace?id=" + result.id);
        } catch (err) {
          setError((err as Error).message);
          setBusy(false);
        }
      }}
    >
      <div className="flex justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="text-xl font-bold">Nová inspirace</h2>
          <ContextHelp topic="writing" />
        </div>
        <button type="button" onClick={close}>
          Zavřít
        </button>
      </div>
      <label>
        Nadpis
        <input
          name="title"
          defaultValue={draft?.title}
          required
          maxLength={140}
        />
      </label>
      <label>
        Upoutávka viditelná před tipem
        <textarea
          name="intro"
          required
          defaultValue={draft?.intro}
          maxLength={500}
        />
      </label>
      <fieldset>
        <legend>Témata · vyber 1 až 3</legend>
        <div className="flex flex-wrap gap-3">
          {topics.map((t) => (
            <label key={t}>
              <input
                type="checkbox"
                name="topic"
                value={t}
                defaultChecked={draft?.topics.includes(t)}
              />{" "}
              {t}
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        Kdo může číst
        <select
          value={scope}
          onChange={(e) => setScope(e.target.value as typeof scope)}
        >
          {Object.entries(scopes)
            .slice(1)
            .map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
        </select>
      </label>
      <label>
        Forma příběhu
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as typeof mode)}
        >
          {Object.entries(modes).map(([v, t]) => (
            <option key={v} value={v}>
              {t}
            </option>
          ))}
        </select>
      </label>
      <details>
        <summary>Jak psát pro co nejvěrnější odhady?</summary>Věk mohou
        prozradit i formulace „po ukončení VŠ“, „při nástupu do penze“,
        letopočty nebo věk dětí. Zkontroluj také nadpis, upoutávku a úvodní
        fotku. Skryj vodítka nebo nech čtenáře nejprve tipovat.
      </details>
      {mode === "mask" && (
        <button type="button" onClick={hide}>
          🔒 Skrýt označená slova do odhalení
        </button>
      )}
      <textarea
        ref={ref}
        aria-label="Text článku"
        placeholder="Napiš svůj příběh…"
        required
        rows={10}
        value={body}
        maxLength={40000}
        onChange={(e) => setBody(e.target.value)}
      />
      {mode === "mask" && (
        <details>
          <summary>Náhled před odhalením</summary>
          <p className="whitespace-pre-line">{masked(body)}</p>
        </details>
      )}
      <label>
        Úvodní fotka · viditelná i před tipem
        <input
          type="file"
          name="cover"
          accept="image/jpeg,image/png,image/webp"
        />
      </label>
      <label>
        Související běžný post · až po standardním odhalení
        <select value={linked} onChange={(e) => setLinked(+e.target.value)}>
          <option value="0">Bez odkazu</option>
          {posts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title || "Post č. " + p.id}
            </option>
          ))}
        </select>
      </label>
      {quiz && (
        <>
          <label>
            Podpis do odhalení
            <select name="alias" defaultValue={draft?.alias ?? "Autor příběhu"}>
              <option>Autor příběhu</option>
              <option>Autorka příběhu</option>
              <option value="">Ukázat moje jméno od začátku</option>
            </select>
          </label>
          <label>
            Samostatné fotky k tipování · 1 až 6
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              required={!draft?.count}
              onChange={(e) => setPics(Array.from(e.target.files || []))}
            />
          </label>
          <p>
            Vyber vlastní fotky, které nepoužíváš v běžném feedu. Tipy se
            započítají podle pravidel AW. Věk dopočítáme z data pořízení.
          </p>
          {Array.from({ length: count }, (_, i) => (
            <label key={i}>
              {pics[i]?.name || "Fotka " + (i + 1)}
              <input
                name={"date" + i}
                type="date"
                defaultValue={draft?.taken[i]}
                required
              />
            </label>
          ))}
          {scope === "public" && !linked ? (
            <label>
              Odhalení
              <select name="timing">
                <option value="now">Hned po všech tipech</option>
                <option value="later">Standardní lhůta AW</option>
              </select>
            </label>
          ) : (
            <p>Platí standardní lhůta AW.</p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="flex gap-4">
        <button disabled={busy} id="draft">
          Uložit koncept
        </button>
        <button disabled={busy} className="storyPrimary">
          {busy ? "Ukládám…" : "Publikovat"}
        </button>
      </div>
    </form>
  );
}
