/**
 * Shares the browser's theme preference between public and signed-in pages.
 */
"use client";

export default function ThemeToggle({ inline = false }: { inline?: boolean }) {
  function toggle(button: HTMLButtonElement) {
    const dark = getComputedStyle(button).getPropertyValue("--aw-current-dark").trim() === "1";
    const next = dark ? "light" : "dark";
    document.documentElement.dataset.awTheme = next;
    try {
      localStorage.setItem("aw-theme", next);
    } catch {
      // The choice still applies for the current document.
    }
  }

  return (
    <button
      type="button"
      className={inline ? "aw-theme-inline" : "aw-theme-toggle"}
      aria-label="Přepnout světlý nebo tmavý režim"
      title="Přepnout světlý nebo tmavý režim"
      onClick={event => toggle(event.currentTarget)}
    >
      <svg className="aw-theme-sun" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
        <circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19m0-14-1.5 1.5m-11 11L5 19" />
      </svg>
      <svg className="aw-theme-moon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M20.8 15.2A9 9 0 0 1 8.8 3.2a9 9 0 1 0 12 12Z" />
      </svg>
      {inline && <><span className="aw-theme-moon">Tmavý režim</span><span className="aw-theme-sun">Světlý režim</span></>}
    </button>
  );
}
