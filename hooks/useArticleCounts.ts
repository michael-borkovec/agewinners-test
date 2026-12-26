/** Read newly unlocked results and connection activity in the header. */
import { useEffect, useState } from "react";
import { call } from "@/lib/inspiration";
export function useArticleCounts(path: string, active: boolean) {
  const [counts, setCounts] = useState({ network: 0, tips: 0 });
  useEffect(() => {
    if (!active) return;
    let valid = true;
    let request = 0;
    const page = path === "/network" ? "network" : "";
    async function reload() {
      try {
        if (document.hidden) return;
        const current = ++request;
        if (page) await call("", { action: "seen", page });
        const data = await call<typeof counts>("?counts");
        if (valid && current === request) setCounts(data);
      } catch {
        return;
      }
    }
    window.addEventListener("aw:tip-views", reload);
    document.addEventListener("visibilitychange", reload);
    void reload();
    const timer = setInterval(reload, 90000);
    return () => {
      window.removeEventListener("aw:tip-views", reload);
      document.removeEventListener("visibilitychange", reload);
      valid = false;
      clearInterval(timer);
    };
  }, [path, active]);
  return active ? counts : { network: 0, tips: 0 };
}
