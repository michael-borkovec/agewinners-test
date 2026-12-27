<!-- Produktové zadání pro Power Score, úrovně komunity a titul AgeWinner. -->
# Úrovně komunity a titul AgeWinner

Pravidla pro Cloudflare a D1. [Provoz a změny dat](AGE_LEVELS_OPERATIONS.md) popisují přesné chování. Tato verze přepočítává profilový AW věk na dnešek. Výpočet AW věku jednotlivé fotky, normalizovaného AW skóre, přesnosti a váhy tipů zůstává stejný.

## Úrovně komunity

| Úroveň | Power Score při postupu | Společné odhalení autora a výsledků |
|---|---:|---:|
| AgeStarter | pod 75 včetně záporných hodnot | 72 hodin |
| AgePlayer | od 75 do méně než 135 | 48 hodin |
| AgeLeader | od 135 | 24 hodin |

AgeLeader výraznou aktivitou pomáhá ostatním členům sítě. O úrovni rozhoduje pouze nezaokrouhlené Power Score. Postup je okamžitý. Po 30 souvislých dnech pod hranicí následuje sestup na odpovídající úroveň. Návrat na hranici lhůtu ruší.

Schválené hranice Power Score jsou 75 a 135. Hranici pro titul vždy přebírat z konfigurace AgeLeadera.

Čas odhalení se stanoví při dokončení tipování všech příslušných fotek postu podle tehdejší úrovně tipujícího. Pozdější změna úrovně termín neposune. Zachovat přístupová práva, soukromí i výjimky pro oprávněné role. AgeWinner nemá kratší lhůtu než AgeLeader.

## Power Score

Pro statistiky, úrovně a výběr obsahu ve Feedu používat stejnou hodnotu. Nezavádět další veřejné skóre. Vyšší Power Score má zvyšovat šanci na zobrazení obsahu v rámci oprávněného publika.

| Složka | Výpočet |
|---|---|
| Tipování A | Za 90 dní, průměrná přesnost v procentech dělená 100 × (0,40 × veřejné tipy + 0,15 × anonymní tipy). Bez tipů 0. |
| Pravidelnost | A × počet různých dní s tipem za 90 dní / 90 × koeficient. Koeficient 0,70 při povoleném zobrazení věku, jinak 0,15. |
| Fotografie | Za 90 dní první desítka po 3 bodech, druhá po 1 bodu, další bez bodů. Nejvýše 40. |
| Pozvánky | Součet 10 % z nezáporných posledních uložených Power Score nejvýše deseti nejlepších aktivních pozvaných, dohromady nejvýše 30 bodů. Zachovat aktivaci po jedné fotce a deseti tipech a platnost 30 dní. |
| Moderace | Odečíst 100 bodů za každou moderací zamítnutou a odstraněnou fotku za 360 dní. |

## AgeWinner

Titul vyžaduje současné splnění všech společných podmínek a alespoň jedné výsledkové cesty. Na profilu stačí jedno označení. Po ztrátě titulu se zobrazí aktuální komunitní úroveň. Titul sám neodhaluje datum narození, věk ani soukromé výsledky.

### Společné podmínky

- AgeLeader s aktuálním Power Score alespoň na hranici AgeLeadera. Ochranná lhůta komunitní úrovně neprodlužuje titul.
- Titul vychází z data narození při registraci. Běžný uživatel nemůže zadané datum změnit. Titul nepotvrzuje ověřenou totožnost ani skutečný věk. Bank iD, připojení sociálních sítí, jejich stáří a počet spojení nemají na titul vliv.
- Alespoň **15 různých fotografií** s kladnou vahou, které právě vstupují do profilového AW skóre. Použít stejnou množinu jako [aktuální výpočet v D1](../lib/cloudflare/aw-metrics.ts). Dnes jde o pětileté období podle data pořízení. Nepřidávat samostatné omezení stáří fotky. Devadesátidenní bonus za nahrávání je nezávislý.
- Rozhoduje **relativní rozdíl věku nejvýše −4,99 %** vztažený ke skutečnému věku v době pořízení fotek. Použít nezaokrouhlené hodnoty. Chybějící údaje nesplňují podmínku. Normalizované AW skóre zůstává samostatnou metrikou.
- Žádná povinná série ověřovacích snímků, povinné focení přes AW ani automatický test AI. Případná budoucí kontrola původu fotek je samostatná otázka.

### Schválený přepočet AW věku a relativního rozdílu (varianta B)

Původní specifikace v ODT definovala profilový AW věk jako vážený průměr AW věků na fotkách. Tento dokument nahrazuje pro profil a statistiky původní definici v bodě 9 a pro nové posty časování v bodech 15 a 16. Hodnota na jednotlivé fotografii zůstává původní.

Označme T dnešní skutečný věk, R vážený průměr skutečných věků při pořízení a A vážený průměr AW věků na stejných fotografiích. V obou průměrech je vahou fotografie součet vah jejích tipů. Počítat z téhož souboru fotek jako AW skóre.

- Relativní rozdíl je `100 × (A − R) / R` pro kladné R. Porovnání pro titul je `10000 × A ≤ 9501 × R`.
- Profilový AW věk pro dnešek je `T + (A − R)`. Hranice ve stejných jednotkách je `T − 0,0499 × R`. Při stejné skladbě fotek samotné narozeniny nic nemění na splnění podmínky.
- Ve statistikách zobrazit odhad pro dnešek, osobní hranici a výslovný stav věkové podmínky. Při shodě zaokrouhlených údajů nabídnout detail. Nezaměnit splnění věkové podmínky se získáním titulu.
- Příklad pro T = 60, R = 56, A = 54 dává odhad 58 let, rozdíl −3,57 % a hranici 57,2056 roku. Podmínka není splněna. Pro samé aktuální fotky při T = R = 60 je hranice 57,006 roku.

### První verze bez srovnávání s vrstevníky

Uvedené prahy jsou výchozí hodnoty pilotu. Obě cesty udělují stejný titul. Veřejný žebříček ani další bodové skóre nejsou potřeba.

**Další společné podmínky pro důvěryhodnost**

- Skutečný aktivní účet dospělého uživatele starý alespoň 120 celých dní od vytvoření profilu AW a ověřený e-mail. Testovací účty a AI jsou vyloučeny. Doba členství a doba na úrovni AgeLeader se mohou překrývat.
- Nepřetržitě alespoň 30 dní na úrovni AgeLeader a aktuálně Power Score alespoň 135. U ochranné lhůty platí pravidlo výše.
- Na právě započítaných fotografiích celkem alespoň 150 platných tipů od alespoň 30 různých dalších účtů. Počítat unikátní tipující napříč všemi fotkami včetně anonymních tipů bez zveřejnění identity. Nestanovovat samostatné minimum na každou fotku.
- Pro pilot nepřidávat další kvóty na aktivní dny nebo počet otipovaných lidí. Pravidelnost se promítá do Power Score.

**Cesta 1 – výjimečný výsledek**

Aktuální relativní rozdíl D je nejvýše −9,99 %. Hranice v dnešních letech je T − 0,0999 × R. Není nutná historie pokroku.

**Cesta 2 – výjimečný pokrok**

- Pokrok měří změna normalizovaného AW skóre (`aw_score_norm_pct`). Nižší hodnota je lepší. Power Score určuje způsobilost přes úroveň AgeLeader. Jeho změna se do pokroku nezapočítává.
- Použít nejstarší doložený výsledek ve sledovaném období od data před 12 kalendářními měsíci do data před 90 dny včetně. Tehdy muselo být k dispozici alespoň 15 započítaných fotek, 150 tipů a 30 různých tipujících. Uživatel nemusel být tehdy AgeLeader. Výchozí den si uživatel nevybírá.
- Pilotní práh je pokles AW skóre alespoň o 3 procentní body. Vyhodnotit `výchozí AW skóre − aktuální AW skóre ≥ 3`. Například změna z −2 % na −5 % přesně splňuje práh, opačná změna je zhoršení. Současně musí platit samostatná věková podmínka D ≤ −4,99 %.
- Alespoň 5 aktuálně započítaných fotografií bylo pořízeno po výchozím dni. Aby k pokroku nestačilo vyřazení starších snímků, ověřujeme, že i vážené AW skóre samotného souboru nových fotek dosáhlo cílového AW skóre nebo nižší hodnoty.
- Okno posouvat každý den. Starší pokrok postupně přestane stačit. Při chybějícím srovnatelném základu ukázat ve statistikách datum zahájení měření a nejbližší možný termín vyhodnocení, pokud je znám. Cesta 1 zůstává dostupná.
- Historické `aw_user_stats_history.aw_score_norm_pct` nemá doklad o počtu fotek, tipů a tipujících k danému dni. Proto se cesta 2 opírá jen o denní záznamy `aw_samples`. Kde podklady chybějí, začít měřit od prvního platného záznamu.

Porovnávat před zaokrouhlením. Pro cestu 2 zobrazit zvlášť výchozí, aktuální a cílové AW skóre, zbývající zlepšení v procentních bodech a osobní hranici věkové podmínky v letech. Cílové normalizované skóre nelze obecně převést na jediný AW věk. Pokud jsou splněny obě cesty, přidělit jen jeden titul.

### Platnost a historie

Bez pevného data expirace. Znovu vyhodnotit po změně rozhodných údajů i při posunu časových oken. Jakmile přestane platit společná podmínka nebo nevyhovuje ani jedna cesta, uzavřít aktuální období. Při opětovném získání založit další období. Historie obsahuje začátek a konec každého získaného titulu, u aktivního období zůstává konec prázdný. Technický výpadek dat sám neprokazuje nesplnění podmínek.

Historie zobrazuje také **celkový počet celých měsíců s titulem**. Aplikace počítá dokončené měsíce od data získání v každém souvislém období, včetně probíhajícího období do dneška. Pokud odpovídající den v měsíci neexistuje, použít poslední den měsíce. Například 31. ledna až 28. února v nepřestupném roce je jeden měsíc. Nedokončené části oddělených období nesčítat.
