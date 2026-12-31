/**
 * Local and draft photo previews for post stories and Inspiration.
 * Release temporary URLs when a file changes or leaves the editor.
 */
"use client";
import { useEffect, useRef } from "react";

export default function PhotoPreview({
  source,
  name,
  remove,
  busy,
}: {
  source: File | string;
  name: string;
  remove: () => void;
  busy: boolean;
}) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url =
      typeof source === "string" ? source : URL.createObjectURL(source);
    if (image.current) image.current.src = url;
    return () => {
      if (typeof source !== "string") URL.revokeObjectURL(url);
    };
  }, [source]);

  return (
    <figure className="w-full max-w-64 space-y-2 rounded-xl border border-slate-400/40 p-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={image}
        alt={name}
        className="h-44 w-full rounded-lg bg-slate-500/10 object-contain"
      />
      <figcaption className="truncate text-sm" title={name}>
        {name}
      </figcaption>
      <button
        type="button"
        disabled={busy}
        onClick={remove}
        aria-label={"Odebrat fotku " + name}
        className="w-full rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800 hover:bg-rose-100"
      >
        Odebrat fotku
      </button>
    </figure>
  );
}
