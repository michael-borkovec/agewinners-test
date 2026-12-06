/** Shows a compact photo caption that expands directly on click or keyboard activation. */
"use client";

import { useEffect, useRef, useState } from "react";

export default function ExpandablePhotoCaption({ text, className = "" }: { text: string; className?: string }) {
  const measurement = useRef<HTMLSpanElement>(null);
  const [overflows, setOverflows] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    const line = measurement.current;
    if (!line) return;
    const measure = () => setOverflows(line.scrollWidth > line.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(line);
    return () => observer.disconnect();
  }, [text]);

  return (
    <div className={`relative min-w-0 text-sm ${className}`}>
      <span ref={measurement} aria-hidden="true" className="pointer-events-none invisible absolute inset-x-0 top-0 block max-w-[42ch] truncate">
        {text}
      </span>
      {overflows || expanded ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          className={`block w-full cursor-pointer rounded text-inherit [text-align:inherit] hover:underline focus-visible:outline focus-visible:outline-2 ${expanded ? "max-h-[28dvh] overflow-y-auto whitespace-pre-wrap break-words" : "max-w-[42ch] truncate decoration-dotted underline underline-offset-2"}`}
        >
          {text}
        </button>
      ) : <span className="block max-w-[42ch] truncate">{text}</span>}
    </div>
  );
}
