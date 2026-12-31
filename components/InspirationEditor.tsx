/** Article authoring, hidden passages and metadata-free JPEG uploads. */
"use client";
import ContextHelp from "@/components/help/ContextHelp";
import PhotoPreview from "./PhotoPreview";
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
  const [maskError, setMaskError] = useState("");
  const [body, setBody] = useState(draft?.body || ""),
    [mode, setMode] = useState(draft?.mode || "read"),
    [scope, setScope] = useState<keyof typeof scopes>("members"),
    [cover, setCover] = useState<File | number | null>(draft?.cover ? 0 : null),
    [pics, setPics] = useState(() =>
      Array.from({ length: draft?.count ?? 0 }, (_, i) => ({
        id: String(i),
        source: (i + 1) as File | number,
        taken: draft?.taken[i] ?? "",
      })),
    ),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [posts, setPosts] = useState<{ id: number; title: string }[]>([]),
    [linked, setLinked] = useState(draft?.draftPost ?? 0);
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
    count = quiz ? pics.length : 0;
  const preview = (source: File | number) =>
    typeof source === "number"
      ? endpoint + "?id=" + draft?.id + "&photo=" + source
      : source;
  function hide() {
    const el = ref.current!;
    const selected = body.slice(el.selectionStart, el.selectionEnd);
    setMaskError("");
    const before = body.slice(0, el.selectionStart);
    if (before.lastIndexOf("[[") > before.lastIndexOf("]]")) {
      setMaskError("Tato část už je skrytá. Označ text mimo dvojité závorky.");
      return;
    }
    if (!selected.trim() || /[\[\]|]/.test(selected)) {
      setMaskError("Označ v textu slova bez hranatých závorek a svislých čar.");
      return;
    }
    const replacement = prompt(
      "Náhradní text před odhalením (prázdné pole zobrazí zámek)",
      "",
    );
    if (replacement === null) return;
    if (/[\[\]|]/.test(replacement)) {
      setMaskError("V náhradním textu nepoužívej hranaté závorky ani svislou čáru.");
      return;
    }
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
          if (quiz && !count)
            throw Error("Přidej alespoň jednu fotku k tipování.");
          const resolvePhoto = async (slot: File | number) => {
            if (typeof slot !== "number") return slot;
            const r = await fetch(
              endpoint + "?id=" + draft?.id + "&photo=" + slot,
            );
            if (!r.ok) throw Error("Fotku nelze načíst.");
            return r.blob();
          };
          const photos = [];
          for (let i = 0; i < count; i++)
            photos.push({
              taken: pics[i].taken,
              data: await jpeg(await resolvePhoto(pics[i].source)),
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
              cover === null
                ? null
                : { data: await jpeg(await resolvePhoto(cover)) },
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
        <div className="space-y-2">
          <p>
            V textu níže označ slova myší nebo dlouhým stiskem na mobilu. Pak
            stiskni tlačítko a zadej náhradu, nebo nech pole prázdné pro zámek.
          </p>
          <button type="button" className="storyPrimary" onClick={hide}>
            🔒 Skrýt označená slova do odhalení
          </button>
          {maskError && <p role="alert">{maskError}</p>}
        </div>
      )}
      <textarea
        ref={ref}
        aria-label="Text článku"
        placeholder="Napiš svůj příběh…"
        required
        rows={10}
        value={body}
        maxLength={40000}
        onChange={(e) => {
          setMaskError("");
          setBody(e.target.value);
        }}
      />
      {mode === "mask" && (
        <details>
          <summary>Náhled před odhalením</summary>
          <p className="whitespace-pre-line">{masked(body)}</p>
        </details>
      )}
      <fieldset className="min-w-0 space-y-3">
        <legend className="mb-2">Úvodní fotka · viditelná i před tipem</legend>
        <label className="storyPrimary cursor-pointer focus-within:ring-2 ring-blue-500">
          {cover === null ? "Vybrat úvodní fotku" : "Změnit úvodní fotku"}
          <input
            type="file"
            className="sr-only"
            disabled={busy}
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) setCover(file);
              e.target.value = "";
            }}
          />
        </label>
        {cover !== null && (
          <PhotoPreview
            source={preview(cover)}
            busy={busy}
            name={typeof cover === "number" ? "Úvodní fotka" : cover.name}
            remove={() => setCover(null)}
          />
        )}
      </fieldset>
      <label>
        Související běžný post · až po standardním odhalení
        <select value={linked} onChange={(e) => setLinked(+e.target.value)}>
          <option value="0">Bez odkazu</option>
          {linked > 0 && !posts.some((p) => Number(p.id) === linked) && (
            <option value={linked}>Post č. {linked}</option>
          )}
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
          <p>Samostatné fotky k tipování · {count} z 6</p>
          {count < 6 && (
            <label className="storyPrimary cursor-pointer focus-within:ring-2 ring-blue-500">
              Přidat fotky k tipování
              <input
                type="file"
                className="sr-only"
                disabled={busy}
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(e) => {
                  const files = Array.from(e.target.files || []);
                  e.target.value = "";
                  if (files.length + count > 6) {
                    setError(
                      "Vyber nejvýše " + (6 - count) + " dalších fotek.",
                    );
                    return;
                  }
                  setError("");
                  setPics([
                    ...pics,
                    ...files.map((source) => ({
                      id: crypto.randomUUID(),
                      source,
                      taken: "",
                    })),
                  ]);
                }}
              />
            </label>
          )}
          <p>
            Vyber vlastní fotky, které nepoužíváš v běžném feedu. Tipy se
            započítají podle pravidel AW. Věk dopočítáme z data pořízení.
          </p>
          <div className="flex flex-wrap gap-4">
            {pics.map(({ id, source, taken }, i) => (
              <div key={id} className="w-full max-w-64 space-y-2">
                <PhotoPreview
                  source={preview(source)}
                  busy={busy}
                  name={
                    typeof source === "number"
                      ? "Fotka " + (i + 1)
                      : source.name
                  }
                  remove={() => setPics(pics.filter((p) => p.id !== id))}
                />
                <label className="block">
                  Datum pořízení fotky č. {i + 1}
                  <input
                    name={"date" + i}
                    type="date"
                    value={taken}
                    onChange={(e) =>
                      setPics(
                        pics.map((p) =>
                          p.id === id ? { ...p, taken: e.target.value } : p,
                        ),
                      )
                    }
                    required
                  />
                </label>
              </div>
            ))}
          </div>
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
