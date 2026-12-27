/**
 * Account-scoped header counts. Coalesce bursts, never reuse another viewer's
 * data and keep the existing 90-second refresh while visible.
 */
import { useEffect, useState } from "react";
import { call } from "@/lib/inspiration";

const empty = { network: 0, tips: 0 };
type Counts = typeof empty;

export function useArticleCounts(path: string, userId: string | null) {
  const [snapshot, setSnapshot] = useState<{ owner: string; counts: Counts }>();
  const network = path === "/network";
  useEffect(() => {
    if (!userId) {
      setSnapshot(undefined);
      return;
    }
    const owner = userId;
    let live = true;
    let running = false;
    let pending = false;
    let timer: ReturnType<typeof setTimeout>;
    function schedule(delay: number) {
      clearTimeout(timer);
      if (live && !document.hidden) timer = setTimeout(refresh, delay);
    }
    async function refresh() {
      if (!live || document.hidden) return;
      if (running) {
        pending = true;
        return;
      }
      running = true;
      try {
        if (network) await call("", { action: "seen", page: "network" });
        if (!live || document.hidden) return;
        const counts = await call<Counts>("?counts");
        if (live && !pending) setSnapshot({ owner, counts });
      } catch {
        // Keep the last successful snapshot for this account until the next tick.
      } finally {
        running = false;
        schedule(pending ? 0 : 90_000);
        pending = false;
      }
    }
    const invalidate = () => schedule(100);
    document.addEventListener("visibilitychange", invalidate);
    window.addEventListener("aw:tip-views", invalidate);
    window.addEventListener("aw-notifications-changed", invalidate);
    schedule(0);
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", invalidate);
      window.removeEventListener("aw:tip-views", invalidate);
      window.removeEventListener("aw-notifications-changed", invalidate);
    };
  }, [network, userId]);
  return snapshot && snapshot.owner === userId ? snapshot.counts : empty;
}
