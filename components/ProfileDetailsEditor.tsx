/**
 * Edit the current user's post or album from the profile library.
 * Use the same ownership-checked updates as PostCard and My Albums.
 */
"use client";
import { useState } from "react";
import { updateAlbumDetails } from "@/lib/api/albums";
import { updateMyPostDetails } from "@/lib/api/posts";

export default function ProfileDetailsEditor({
  kind,
  id,
  title,
  description,
}: {
  kind: "post" | "album";
  id: number;
  title: string | null;
  description: string | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const post = kind === "post";
  const back = post ? "/profile/posts/" + id : "/profile/albums/" + id;
  return (
    <form
      className="grid gap-4 p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const name = String(fields.get("title")).trim();
        const text = String(fields.get("description")).trim();
        if (!name) return setError("Doplň název.");
        setBusy(true);
        setError("");
        try {
          if (post)
            await updateMyPostDetails({ postId: id, title: name, text });
          else
            await updateAlbumDetails({
              albumId: id,
              title: name,
              description: text,
            });
          location.replace(back);
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Změny se nepodařilo uložit.",
          );
          setBusy(false);
        }
      }}
    >
      <label>
        {post ? "Název postu" : "Název alba"}
        <input
          required
          disabled={busy}
          className="mt-1 block w-full rounded-lg border p-3"
          name="title"
          defaultValue={title ?? ""}
        />
      </label>
      <label>
        {post ? "Text postu" : "Popis alba"}
        <textarea
          disabled={busy}
          className="mt-1 block w-full rounded-lg border p-3"
          name="description"
          rows={5}
          defaultValue={description ?? ""}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button
          disabled={busy}
          className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white"
        >
          {busy ? "Ukládám…" : "Uložit změny"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => location.replace(back)}
          className="rounded-lg border px-4 py-2"
        >
          Zrušit
        </button>
      </div>
    </form>
  );
}
