/** Measure the actual chart container, including narrow desktop columns. */
import { useState, useCallback, useEffect } from "react";
export function usePlotWidth() {
  const [root, setRoot] = useState<SVGSVGElement | null>(null);
  const [width, setWidth] = useState(640);
  const ref = useCallback((svg: SVGSVGElement | null) => setRoot(svg), []);
  useEffect(() => {
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    observer.observe(root);
    return () => observer.disconnect();
  }, [root]);
  return { width, ref };
}
