/** Read newly unlocked results and connection activity in the header. */
import { useEffect, useState } from "react";
import { call } from "@/lib/inspiration";
export function useArticleCounts(path: string, active: boolean) {
  const [counts, setCounts] = useState({ network: 0, tips: 0 });
  useEffect(() => {
    if (!active) return;
    let valid = true;
    const page =
      path === "/network" ? "network" : path === "/my-tips" ? "tips" : "";
    async function reload() {
      try {
        if (document.hidden) return;
        if (page) await call("", { action: "seen", page });
        const data = await call<typeof counts>("?counts");
        if (valid) setCounts(data);
      } catch {
        return;
      }
    }
    void reload();
    const timer = setInterval(reload, 90000);
    return () => {
      valid = false;
      clearInterval(timer);
    };
  }, [path, active]);
  return active ? counts : { network: 0, tips: 0 };
}
