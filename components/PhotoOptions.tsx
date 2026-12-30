/**
 * Photo options shared by PostCard and My Tips.
 * Match the painted photo bounds, including centered object-contain previews.
 */
"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

export function PhotoOptions({ open, onChange, children, contain }: {
  open: boolean;
  contain?: boolean;
  onChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const node = box.current;
    const img = node?.parentElement?.querySelector<HTMLImageElement>("img[data-aw-preview]");
    if (!node || !img) return;
    if (!contain) { node.style.inset = '0'; return; }
    function align() {
      if (!node || !img) return;
      const { width, height } = img.getBoundingClientRect();
      const fit = getComputedStyle(img).objectFit === "contain" && img.naturalWidth && img.naturalHeight;
      const scale = fit ? Math.min(width / img.naturalWidth, height / img.naturalHeight) : 1;
      node.style.inset = fit
        ? `${Math.max(0, (height - img.naturalHeight * scale) / 2)}px ${Math.max(0, (width - img.naturalWidth * scale) / 2)}px`
        : "0";
    }
    const observer = new ResizeObserver(align);
    observer.observe(img);
    img.addEventListener("load", align);
    align();
    return () => {
      observer.disconnect();
      img.removeEventListener("load", align);
    };
  }, [contain]);

  useLayoutEffect(() => {
    const node = box.current;
    if (!open || !node) return;
    function outside(e: Event) {
      if (e.target instanceof Node && !node?.contains(e.target)) onChange(false);
    }
    function escape(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      e.preventDefault();
      onChange(false);
      trigger.current?.focus({ preventScroll: true });
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open, onChange]);

  return (
    <div ref={box} className="pointer-events-none absolute inset-0 z-10">
      <button ref={trigger} type="button" aria-label="Možnosti fotky" aria-expanded={open}
        className="pointer-events-auto absolute right-0 top-0 grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-emerald-600"
        onClick={() => onChange(!open)}>
        <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"
          className="rounded-full bg-white/80 fill-slate-800 shadow-sm backdrop-blur-sm hover:bg-white">
          <circle cx="8" cy="14" r="1.7" /><circle cx="14" cy="14" r="1.7" /><circle cx="20" cy="14" r="1.7" />
        </svg>
      </button>
      {open && (
        <div className="pointer-events-auto absolute right-2 top-10 w-44 max-w-[calc(100%_-_1rem)] max-h-[calc(100%_-_3rem)] overflow-auto rounded-xl bg-white p-1 shadow-lg"
          onClick={() => onChange(false)}>
          {children}
        </div>
      )}
    </div>
  );
}

export function PhotoOption({ children, onClick, danger, disabled }: {
  children: ReactNode;
  onClick: () => void | Promise<void>;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button type="button" disabled={disabled} onClick={() => void onClick()}
      className={`block min-h-11 w-full rounded-lg px-2 py-2 text-left text-sm font-medium hover:bg-emerald-50 focus-visible:bg-emerald-50 disabled:opacity-50 ${danger ? "text-rose-700" : "text-slate-800"}`}>
      {children}
    </button>
  );
}
