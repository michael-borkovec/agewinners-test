/** Shared introduction for the demo entrance and the compact persona toolbar. */
export default function DemoIntro({compact = false}: {compact?: boolean}) {
  const title = "K čemu je AgeWinners?";
  const description = <>
    <p>Na kolik let působíš na ostatní? V AgeWinners můžeš nahrát fotky z různých období života. Ostatní tipují, kolik ti bylo při focení. Z jejich odhadů se dozvíš svůj AW věk a v části Můj vývoj uvidíš, jak se mění v čase.</p>
    <p>Ve Feedu si vyzkoušíš vlastní odhad. V Inspiraci poznáš i příběhy za fotkami. Někdy tipem odemkneš celé vyprávění, jindy ve Skrývači doplníš chybějící místa. U ukázkových AI příběhů v demu uvidíš výsledek hned po potvrzení všech tipů.</p>
  </>;
  if (compact) return <details name="demo-info">
    <summary className="cursor-pointer font-semibold">O AgeWinners</summary>
    <div className="absolute left-0 top-full z-10 mt-2 max-h-[60dvh] w-[min(22rem,calc(100vw-2rem))] space-y-3 overflow-y-auto rounded-xl border bg-white p-4 text-slate-900 shadow-lg sm:left-auto sm:right-0">
      <strong>{title}</strong>{description}
      <a className="inline-block font-semibold text-emerald-800 underline underline-offset-4" href="/demo?guide=1">Spustit průvodce s Hanou →</a>
    </div>
  </details>;
  return <section className="mx-auto mt-4 max-w-2xl space-y-2 text-left text-sm leading-relaxed text-white/90 sm:text-base">
    <h2 className="font-bold text-white">{title}</h2>{description}
  </section>;
}
