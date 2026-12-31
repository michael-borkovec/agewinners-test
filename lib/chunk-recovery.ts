/** Install before hydration, including when the app bundle itself cannot load. */
export const chunkRecovery = String.raw`
(() => {
  const key = "aw-chunk-retry";
  let handled = false;
  let edited = false;
  document.addEventListener("input", () => { edited = true; }, true);
  function promptReload() {
    if (!document.body) {
      document.addEventListener("DOMContentLoaded", promptReload, { once: true });
      return;
    }
    const bar = document.createElement("div");
    bar.setAttribute("role", "alert");
    bar.style.cssText = "position:fixed;inset:auto 12px 12px;max-width:620px;margin:auto;background:#17382f;color:white;z-index:2147483647;padding:14px;border-radius:12px;font:15px/1.5 system-ui";
    bar.textContent = "Část stránky se nenačetla. Před obnovením si zkopíruj rozepsaný text. ";
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = "color:white;text-decoration:underline;padding:8px;cursor:pointer";
    button.textContent = "Obnovit stránku";
    button.onclick = () => location.reload();
    bar.append(button);
    document.body.append(bar);
  }
  function recover(url) {
    if (handled || !url) return;
    let src;
    try { src = new URL(url, location.href); } catch { return; }
    if (src.origin !== location.origin || !/^\/_next\/static\/chunks\/[^?#]+\.js$/.test(src.pathname)) return;
    handled = true;
    try {
      const now = Date.now();
      if (!edited && navigator.onLine && now - Number(sessionStorage.getItem(key) || 0) > 120000) {
        sessionStorage.setItem(key, String(now));
        location.reload();
        return;
      }
    } catch { /* No automatic retry without loop protection. */ }
    promptReload();
  }
  function importFailed(error) {
    const message = String(error?.message || "");
    if (/dynamically imported module|importing a module script|Loading chunk .* failed/i.test(message))
      recover(message.match(/https?:\/\/[^\s"']+?\.js\b/)?.[0]);
  }
  window.addEventListener("vite:preloadError", e => importFailed(e.payload));
  window.addEventListener("unhandledrejection", e => importFailed(e.reason));
  window.addEventListener("error", e => {
    if (e.target instanceof HTMLScriptElement) recover(e.target.src);
    else importFailed(e.error);
  }, true);
})();
`;
