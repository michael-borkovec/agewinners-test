/** Track visible My Tips results in the list and the gallery, once per post. */
import { useEffect, type Dispatch, type SetStateAction } from "react";
import type { MyTipPostGroup } from "@/lib/api/myTips";
import { call } from "@/lib/inspiration";

export function useTipResultViews(
  enabled: boolean,
  groups: MyTipPostGroup[],
  setGroups: Dispatch<SetStateAction<MyTipPostGroup[]>>,
) {
  useEffect(() => {
    if (!enabled || typeof IntersectionObserver === "undefined") return;
    const unread = new Map<number, number>();
    for (const g of groups)
      if (g.unreadVersion) unread.set(g.postId, g.unreadVersion);
    if (!unread.size) return;

    const visible = new Set<Element>();
    const since = new Map<Element, number>();
    const watched = new Set<Element>();
    let sending = false;
    let retryAfter = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.intersectionRatio >= 0.5 && watched.has(entry.target))
            visible.add(entry.target);
          else {
            visible.delete(entry.target);
            since.delete(entry.target);
          }
        }
      },
      { threshold: [0, 0.5] },
    );

    function sync() {
      for (const node of watched) {
        if (node.isConnected) continue;
        observer.unobserve(node);
        watched.delete(node);
        visible.delete(node);
        since.delete(node);
      }
      for (const node of document.querySelectorAll("[data-tip-result]")) {
        if (
          watched.has(node) ||
          !unread.has(Number(node.getAttribute("data-tip-result")))
        )
          continue;
        watched.add(node);
        observer.observe(node);
      }
    }
    const changes = new MutationObserver(sync);
    changes.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["data-tip-result"],
    });
    sync();

    async function check() {
      if (document.hidden || sending || performance.now() < retryAfter) return;
      const now = performance.now();
      const ready = new Map<number, number>();
      for (const node of visible) {
        const id = Number(node.getAttribute("data-tip-result"));
        const version = unread.get(id);
        const box = node.getBoundingClientRect();
        // Ignore cards covered by a dialog, gallery or sticky navigation.
        const top = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        if (!version || !top || !node.contains(top)) {
          since.delete(node);
          continue;
        }
        if (!since.has(node)) since.set(node, now);
        if (now - since.get(node)! >= 1000) ready.set(id, version);
        if (ready.size === 50) break;
      }
      if (!ready.size) return;
      sending = true;
      try {
        const receipts = Array.from(ready, ([postId, version]) => ({
          postId,
          version,
        }));
        await call("", { action: "tipViews", receipts });
        setGroups((current) =>
          current.map((g) =>
            g.unreadVersion && ready.get(g.postId) === g.unreadVersion
              ? { ...g, unreadVersion: undefined }
              : g,
          ),
        );
        window.dispatchEvent(new Event("aw:tip-views"));
      } catch {
        retryAfter = performance.now() + 10000;
      } finally {
        sending = false;
      }
    }
    const reset = () => since.clear();
    document.addEventListener("visibilitychange", reset);
    const timer = window.setInterval(check, 250);
    return () => {
      document.removeEventListener("visibilitychange", reset);
      window.clearInterval(timer);
      changes.disconnect();
      observer.disconnect();
    };
  }, [enabled, groups, setGroups]);
}
