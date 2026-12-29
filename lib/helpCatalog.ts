/**
 * File purpose
 * - Central catalog for contextual and global help content
 * Main responsibilities
 * - Keep modal help and global help in sync
 * - Provide labels, structured content, and navigation paths
 * Related APIs, components, or modules
 * - components/HelpIconButton.tsx
 * - components/help/StandardHelpContent.tsx
 * - app/help/page.tsx
 */

import { contextHelp } from "./contextHelp";

export type HelpCard = {
  title: string;
  text: string;
  kind?: "line" | "diagonal" | "solid" | "dashed";
};

export type HelpEntry = {
  key: string;
  sectionId: string;
  sectionTitle: string;
  groupTitle?: string;
  overviewTitle?: string;
  overviewText?: string;
  title: string;
  intro: string;
  cards: HelpCard[];
  tip?: string;
};

const statsOverviewIntro =
  "Můj vývoj je analytická část AW: místo, kde se jednotlivé fotky, tipy a zápisy skládají do delšího příběhu. Najdeš tu AW věk, AW skóre, aktivitu, návštěvnost, přesnost tipů, výzvy i dobrovolné wellbeing záznamy. Smyslem není jen vidět jedno číslo, ale pochopit trend — co se mění, co zůstává stabilní a kde má smysl podívat se hlouběji.";

export const helpCatalog: HelpEntry[] = [
  {
    key: "profile-card",
    sectionId: "profile-card",
    sectionTitle: "Profilová karta",
    title: "Profilová karta",
    intro:
      "Profilová karta vytváří první dojem z tvého účtu. Fotka má jasně ukazovat tvůj obličej a bio má krátce vystihnout, kdo jsi.",
    cards: [
      {
        title: "Vhodný portrét",
        text: "Použij přirozenou fotografii podobnou občanské nebo profesionální profilové fotce, ideálně od pasu či hrudi výše. Obličej musí být dobře rozpoznatelný a nezakrytý.",
      },
      {
        title: "Bez uříznuté hlavy",
        text: "Celá hlava včetně vlasů musí zůstat v záběru. Nech kolem ní dost místa, aby kruhový ořez v navigaci a profilu neodřízl čelo, bradu ani vlasy.",
      },
      {
        title: "Čemu se vyhnout",
        text: "Nevybírej vzdálenou postavu, záběr zezadu, skupinovou fotografii ani snímek, na kterém obličej zakrývají vlasy, brýle, stín nebo jiné předměty.",
      },
      {
        title: "Sociální sítě",
        text: "V profilu otevři Sociální sítě. Zadej jméno nebo adresu, vyber publikum a ulož. Náhled ukáže, co vidí tvoje spojení a ostatní členové AW. Web a veřejný e-mail mají vlastní nastavení v Soukromí.",
      },
      {
        title: "Bio a zájmy",
        text: "Bio nech krátké a výstižné. Podrobnější zájmy, aktivity a životní styl doplň v části O mně, aby tě ostatní mohli lépe poznat a najít.",
      },
    ],
    tip: "Před uložením se podívej na malý kruhový náhled. Pokud v něm obličej není okamžitě jasný, zvol bližší a lépe komponovaný portrét.",
  },
  {
    key: "feed",
    sectionId: "feed",
    sectionTitle: "Feed",
    title: "Feed",
    intro: "Ve Feedu odhaduješ věk lidí v době pořízení fotky. V jedné sadě uvidíš až osm snímků.",
    cards: [
      { title: "Odeslání tipu", text: "Zadej věk do políčka nebo použij posuvník. Zelenou fajfkou odhad potvrď. V demu se zkušební tip neukládá." },
      { title: "Další sada", text: "Počítadlo ukazuje, kolik fotek už máš hotových. Po osmém úspěšném tipu se automaticky načte další sada." },
      { title: "Filtr a obnovení", text: "Trychtýř otevře výběr tagů a skrytých fotek. Plný trychtýř značí aktivní filtr. Kruhové šipky načtou další sadu se stejným filtrem i před dokončením osmičky." },
      { title: "Když není co tipovat", text: "Zruš omezení tagů nebo zkontroluj, zda nevybíráš pouze skryté fotky. Vlastní snímky se ti k tipování nenabízejí." },
    ],
  },
  {
    key: "my-posts",
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Moje posty",
    intro: "Přes Přidat post nahraješ nové fotky. Své články najdeš v Inspiraci pod Moje články.",
    cards: [
      { title: "Nový post", text: "Přidej fotky a zkontroluj jejich data pořízení. K postu můžeš připojit příběh. Editor můžeš sbalit a během návštěvy stránky se k němu vrátit." },
      { title: "Úpravy", text: "V nabídce postu najdeš úpravu názvu a textu. Pro změnu údajů u jednotlivého snímku otevři editaci fotky." },
      { title: "Filtr a obnovení", text: "Trychtýřem vyber tagy fotek. Pokud post chybí, zruš filtr. Kruhové šipky načtou aktuální obsah." },
    ],
  },
  {
    key: "photo-tags",
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Tagy fotek",
    intro:
      "Tagy pomáhají fotku zařadit do správného kontextu pro filtrování, výzvy a pozdější statistiky. Nejde o hodnocení člověka, ale o praktický popis toho, jaký typ fotky nahráváš.",
    cards: [
      {
        title: "Výchozí tagy",
        text: "Použij je jako hlavní třídění fotky. Když není vidět obličej, vyber Postava bez obličeje i tehdy, když jde zároveň o sport, plavky nebo společenské oblečení.",
      },
      {
        title: "AW směr",
        text: "Popisuje kontext dojmu z fotky: pohyb, styl, výživa, regenerace nebo péče. AW sleduje dojem komunity, ne zdravotní účinek ani biologický věk.",
      },
      {
        title: "Moje výzvy",
        text: "Vyber jen výzvu, do které fotka opravdu patří. Díky tomu se později správně započítá do porovnání a sdílené karty výzvy.",
      },
      {
        title: "Vlastní tagy",
        text: "Piš je krátce a jednotně. Lepší je jeden opakovaně používaný tag než mnoho podobných variant, které se budou hůř filtrovat.",
      },
    ],
    tip: "Netaguj každou drobnost. Stačí několik přesných tagů, podle kterých fotku později najdeš.",
  },
  {
    key: "my-tips",
    sectionId: "my-tips",
    sectionTitle: "Moje tipy",
    title: "Moje tipy",
    intro: "Tady se můžeš vrátit ke svým odhadům u fotek ostatních a sledovat, co už se odhalilo.",
    cards: [
      { title: "Jak hledat", text: "Trychtýřem vyber stav tipu. V části Upřesnit výběr najdeš také chybějící tipy a běžící odpočty. Plný trychtýř značí aktivní filtr." },
      { title: "Zbývající fotky", text: "U nedokončeného postu si můžeš zobrazit zbývající dostupné fotky a rovnou je otipovat. Po posledním tipu se u fotek ukáže čas do odhalení." },
      { title: "Další výsledky", text: "Filtr prohledává načtené tipy. Pokud chybí starší výsledek, použij Načíst další tipy nebo zruš filtr." },
      {title:"Kdy uvidím výsledky?",text:"Tipni všechny fotky v postu. Autor, výsledky a komentáře se pak odhalí společně. Odpočet určí tvoje úroveň při posledním tipu. U starších postů může ještě běžet původní lhůta."},
      {title:"Co znamená číslo v menu?",text:"Každý nový odhalený post se počítá jednou. Odečte se, když na chvíli uvidíš výsledek v přehledu nebo v galerii."},
    ],
  },
  {
    key: "network",
    sectionId: "network",
    sectionTitle: "Moje síť",
    title: "Moje síť",
    intro:
      "Pod nadpisem vyber Spojení, sledování, žádosti nebo blokované uživatele. Vidíš tu své kontakty, sledování, příchozí i odchozí žádosti a můžeš vyhledávat další lidi podle toho, koho chceš najít nebo s kým chceš zůstat ve spojení. Sekce pomáhá držet sociální část aplikace přehlednou: jiné je vzájemné spojení, jiné pouhé sledování a jinou roli mají žádosti, které teprve čekají na rozhodnutí.",
    cards: [
      { title: "Spojení", text: "Žádost o spojení musí druhá strana přijmout. Sledování je jednostranné." },
      { title: "Hledání a obnovení", text: "Trychtýř otevře pokročilé hledání. Plná ikona značí nastavené podmínky. Kruhové šipky obnoví kontakty a žádosti." },
      { title: "Blokace", text: "Pokud někoho nemůžeš najít, zkontroluj aktivní filtry a seznam blokovaných uživatelů." },
    ],
    tip: "Příchozí žádosti najdeš i v upozorněních, ale úplný přehled drží právě Moje síť.",
  },
  {
    key: "notifications",
    sectionId: "notifications",
    sectionTitle: "Upozornění",
    title: "Upozornění",
    intro:
      "Upozornění jsou tvoje vstupní brána k tomu, co se v AW právě stalo. Shromažďují nové žádosti, změny v síti i komentáře k tvým fotkám, takže nemusíš procházet každou sekci zvlášť. Používej je pro rychlou reakci na nové dění a nastavením si nech jen ty typy zpráv, které pro tebe mají skutečnou hodnotu.",
    cards: [
      { title: "Co shrnují", text: "Žádosti o spojení, změny v síti a komentáře k tvým fotkám." },
      { title: "Nastavení", text: "Ozubené kolečko otevře výběr typů upozornění. Po úpravě přepínačů stiskni Uložit." },
      { title: "Rychlé akce", text: "Příchozí žádosti můžeš vyřídit přímo z upozornění." },
    ],
    tip: "Akce Obnovit načte aktuální přehled, když čekáš na novou aktivitu.",
  },
  {
    key: "changes-overview",
    sectionId: "changes",
    sectionTitle: "Starší kolekce",
    title: "Starší kolekce",
    intro: "V albech můžeš ukázat vlastní proměnu pomocí postů a fotografií.",
    cards: [
      { title: "Změny", text: "Otevři existující kolekci nebo založ novou. Vyber název a popis, podle kterých ji později poznáš." },
      { title: "Fotografie změn", text: "Pomocí trychtýře zúžíš výběr. Datum pořízení říká, kdy fotka vznikla, datum zveřejnění označuje její publikaci." },
      { title: "Osobní výzvy", text: "Odkaz do Inspirace otevře články s tématem Osobní výzvy." },
    ],
  },
  {
    key: "messages",
    sectionId: "messages",
    sectionTitle: "Zprávy",
    title: "Zprávy",
    intro: "V části Zprávy najdeš své konverzace a můžeš začít rozhovor s kontaktem.",
    cards: [
      { title: "Nová zpráva", text: "Vyhledej příjemce mezi svými spojeními. V konverzacích můžeš vidět také zprávy související se žádostmi o spojení." },
      { title: "Odpovědi a reakce", text: "U zprávy můžeš zvolit odpověď na konkrétní text nebo přidat emoji. U vlastních zpráv sleduj stav přečtení." },
      { title: "Když tě někdo obtěžuje", text: "V nabídce konverzace najdeš blokování a nahlášení. V hlášení upřesni, které zprávy se týká." },
    ],
  },
  {
    key: "challenge-create",
    sectionId: "changes",
    sectionTitle: "Starší kolekce",
    title: "AW výzvy",
    intro: "Výzva porovnává start a cíl, ale nemění oficiální výpočet AW skóre.",
    cards: [
      { title: "Start", text: "Při vytvoření se uloží aktuální AW skóre jako startovní hodnota." },
      { title: "Konec", text: "Na konci výzvy se porovná s konečným AW skóre podle existujících pravidel." },
      { title: "Co už nezměníš", text: "Startovní hodnota, cíl a původní termín se po spuštění zamknou. Termín můžeš prodloužit." },
    ],
    tip: "Soukromý cíl můžeš později zveřejnit, ale základ výzvy si před spuštěním dobře rozmysli.",
  },
  {
    key: "challenge-list",
    sectionId: "changes",
    sectionTitle: "Starší kolekce",
    title: "Moje výzvy",
    intro: "Seznam uložených výzev a jejich aktuálního stavu.",
    cards: [
      { title: "Uložené hodnoty", text: "Startovní a cílové AW skóre jsou uložené hodnoty pro porovnání průběhu." },
      { title: "Co můžeš upravit", text: "U aktivní výzvy můžeš upravit název a viditelnost, prodloužit termín, vytvořit tag nebo sdílet odkaz." },
      { title: "Párování fotek", text: "Fotky se párují buď automaticky podle období, nebo přes tag výzvy." },
    ],
    tip: "Když chceš přesně řídit, které fotky do výzvy patří, použij tag výzvy.",
  },
  {
    key: "aw-age-time",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "AW věk",
    title: "AW věk v čase",
    intro: "Graf ukazuje vývoj tvého AW věku v čase.",
    cards: [
      { title: "Zelená čára", text: "Tvůj AW věk. Když je níž než šedá diagonála, fotky působí mladším dojmem.", kind: "line" },
      { title: "Šedá diagonála", text: "Referenční věk, vůči kterému graf porovnává vývoj.", kind: "diagonal" },
      { title: "Plná čára", text: "Období s dostupnými daty.", kind: "solid" },
      { title: "Přerušovaná čára", text: "Pro část období chybí hodnota AW věku. Kliknutím na zelený bod otevřeš jeho detail.", kind: "dashed" },
    ],
    tip: "Přepínačem Pohled měníš časový rozsah. Kliknutím na zelený bod otevřeš detail roku a můžeš přejít na fotky z tohoto období.",
  },
  {
    key: "stats-aw-age",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "AW věk",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "AW věk přenáší odhady na dnešek. Pokud ti na čtyři roky staré fotce tipovali o dva roky méně, i pro dnešek se počítá rozdíl dvou let. V grafu uvidíš, jak se odhady měnily.",
    cards: [
      { title: "AW věk v čase", text: "Dlouhodobý vývoj podle období, ve kterých máš dostupná data." },
      { title: "Po jednotlivých fotkách", text: "Detailní pohled na rozdíl mezi skutečným věkem a dojmem konkrétní fotky." },
      { title: "Podle generací", text: "Srovnání toho, jak tě v průměru vnímají různé věkové skupiny tipujících." },
    ],
    tip: "Začni trendem v čase a do detailu po fotkách jdi až ve chvíli, kdy chceš pochopit, co ho vytváří.",
  },
  {
    key: "stats-activity",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "Aktivita",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "Aktivita spojuje vlastní přihlášení s publikováním, tipováním, komentáři a reakcemi. Denní pohled ukazuje přesné časy přihlášení, delší období používají týdenní nebo roční součty.",
    cards: [
      { title: "50 dní", text: "Přesné časy přihlášení a aktivita po dnech." },
      { title: "Poslední rok", text: "Počet přihlášení a aktivita po týdnech." },
      { title: "Celý život", text: "Počet přihlášení a aktivita po letech." },
    ],
    tip: "Historické login-only dny před zavedením evidence nelze zpětně doplnit; starší historie proto vychází z prokazatelné aktivity.",
  },
  {
    key: "stats-posts",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "Vývoj příspěvků",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro: "Porovnej až deset příspěvků podle vybraného sloupce.",
    cards: [
      { title: "Řazení", text: "Klikni na záhlaví sloupce. Dalším kliknutím obrátíš pořadí." },
      { title: "Co porovnávat", text: "Komentáře zahrnují post i jeho fotky. Lajky a tipy se sčítají za fotky v postu." },
      { title: "Zobrazení", text: "Počet zobrazení se zatím nesbírá. Nula v tomto sloupci neznamená, že příspěvek nikdo neviděl." },
    ],
  },
  {
    key: "stats-traffic",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "Návštěvnost",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro: "Přehled ukazuje návštěvy tvého profilu za posledních 30 dní.",
    cards: [
      { title: "Návštěvy a návštěvníci", text: "Jeden člověk může přijít vícekrát. Mezi unikátními návštěvníky se za celé období počítá jen jednou." },
      { title: "Graf a seznam", text: "V grafu porovnáš jednotlivé dny. Pod ním najdeš poslední návštěvy s časem zobrazení." },
    ],
  },
  {
    key: "stats-wellbeing",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "Wellbeing / Lifestyle",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "Wellbeing / Lifestyle spojuje dobrovolné osobní záznamy s dlouhodobým pohledem na každodenní rytmus. Umožňuje vedle obsahu a tipování sledovat i náladu, energii, spánek, pohyb nebo návyky — tedy jemnější vrstvu života, která může pomoci chápat vlastní vývoj v širším kontextu.",
    cards: [
      { title: "Denní stav", text: "Nálada, energie, spánek, pohyb, hydratace a strava." },
      { title: "Trend", text: "Dlouhodobé grafy pomáhají vidět, co se opakuje." },
      { title: "Plány", text: "Návyky a osobní výzvy převádějí záměr do konkrétního nastavení." },
    ],
    tip: "Ber wellbeing jako dobrovolný osobní kompas, ne jako zdravotní diagnózu.",
  },
  {
    key: "stats-challenges",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "Výzvy",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "Výzvy shrnují, jak si stojí tvoje cílené pokusy o posun v čase. Místo obecného trendu sledují konkrétní cestu se startem, cílem, termínem a vybraným rozsahem fotek, takže dobře ukazují, jak se vyvíjí záměr, který sis předem pojmenoval.",
    cards: [
      { title: "Start a cíl", text: "Pracují s uloženým startovním a cílovým AW skóre." },
      { title: "Rozsah fotek", text: "Výzva může sledovat období nebo speciální tag." },
      { title: "Sdílení", text: "Veřejný odkaz umožní ukázat kartu výzvy i mimo samotný přehled." },
    ],
    tip: "Výzva je dobrá tam, kde chceš sledovat konkrétní cestu, ne jen obecný trend.",
  },
  {
    key: "stats-accuracy",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "Moje přesnost",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "Moje přesnost ukazuje, jak se vyvíjí kvalita tvého tipování i jeho objem. Díky spojení přesnosti a počtu tipů vidíš nejen to, jestli odhaduješ lépe, ale také zda se výsledek opírá o pravidelnou zkušenost nebo jen o několik jednotlivých období.",
    cards: [
      { title: "Přesnost tipů", text: "Jak blízko jsou tvoje odhady skutečnému věku." },
      { title: "Počet tipů", text: "Kolik odhadů jsi provedl po dnech, měsících nebo letech." },
    ],
    tip: "Společně tyto dva grafy ukazují nejen kolik tipuješ, ale i jak se v tom zlepšuješ.",
  },
  {
    key: "stats-power-score",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "Power skóre",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "Přesné a pravidelné tipy, vlastní fotky a aktivní pozvánky zvyšují Power Score. Vyšší úroveň zkracuje čekání na výsledky a pomáhá tvým příspěvkům ve Feedu.",
    cards: [
      {title:"Úrovně",text:"Začínáš jako AgeStarter. Přehled ukazuje, kolik ti chybí na AgePlayer nebo AgeLeader. Při poklesu máš čas získat body zpět."},
      {title:"AgeWinner",text:"Jako AgeLeader můžeš získat titul za výjimečný výsledek nebo zlepšení AW skóre. V přehledu uvidíš svoje cíle i to, co ještě chybí."},
      {title:"Karty výsledků",text:"V Mém vývoji v části Power Score můžeš uložit obrázek své úrovně, titulu, přesnosti nebo zlepšení. Před sdílením zkontroluj náhled. Jméno doplníš jen pokud chceš."},
      {title:"Délka členství",text:"Pro titul potřebuješ účet alespoň 120 dní a potvrzený e-mail. Věk vychází z data narození při registraci. Sociální sítě pro získání titulu nepotřebuješ."},
    ],
    tip:"Power Score nemění tvůj AW věk ani váhu tvých tipů.",
  },
  {
    key: "stats-aw-invites",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "AW pozvánky",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "AW pozvánky ukazují, jak se noví lidé zapojili díky tvému odkazu a jak se jejich skutečná aktivita promítá do bonusu. Sekce odlišuje pouhé použití odkazu od opravdové aktivace, takže vidíš nejen kolik lidí přišlo, ale i kdo se do AW skutečně zapojil.",
    cards: [
      { title: "Aktivace", text: "Počítá se registrace, alespoň 1 fotka a 10 tipů." },
      { title: "Doba bonusu", text: "Bonus běží 30 dní od aktivace." },
      { title:"Sdílení a zdroje",text:"V profilové kartě vyber zdroj odkazu nebo ukaž QR kód. Přehled počítá otevření registrace, registrace a aktivace. Zdroj odpovídá odkazu, který jsi připravil." },
      { title: "Limit", text: "Do bonusu se počítá nejvýše 10 aktivních pozvánek s nejvyšším Power skóre." },
    ],
    tip: "Nejde jen o počet pozvaných, ale o to, zda se skutečně zapojí.",
  },
  {
    key: "stats-aw-score",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    title: "AW skóre",
    overviewTitle: "Můj vývoj",
    overviewText: statsOverviewIntro,
    intro:
      "AW skóre spojuje trend, rozklad a nejsilnější vlivy do jednoho pohledu na výsledek. Pomáhá přejít od otázky „jaké skóre mám“ k užitečnější otázce „z čeho se skládá, jak se mění a které příspěvky s ním nejvíc hýbou“.",
    cards: [
      { title: "Trend", text: "Denní, týdenní a měsíční pohled na vývoj." },
      { title: "Rozklad", text: "Přehled toho, z čeho se skóre skládá." },
      { title: "Vlivné příspěvky", text: "Obsah, který měl na AW největší dopad." },
    ],
    tip: "Nejdřív se podívej na trend, potom teprve na to, co ho nejvíc tvoří.",
  },
  {
    key: "photo-scatter",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "AW věk",
    title: "Po jednotlivých fotkách",
    intro: "Každá značka představuje jednu fotku. Kliknutím zobrazíš snímek, skutečný věk při jeho pořízení a AW věk.",
    cards: [
      { title: "Zelený trojúhelník", text: "Fotka působí mladším dojmem." },
      { title: "Červený trojúhelník", text: "Fotka působí starším dojmem." },
      { title: "Šedá tečka", text: "Rozdíl mezi skutečným a AW věkem je menší než půl roku." },
    ],
    tip: "Kliknutím na značku otevřeš zvětšenou fotku a její základní hodnoty.",
  },
  {
    key: "activity-days",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Aktivita",
    title: "Aktivita po dnech",
    intro: "Denní historie posledních až 50 dní.",
    cards: [
      { title: "Co sleduje", text: "Fotky, posty, komentáře, tipy a lajky." },
      { title: "Jak číst graf", text: "Každý den ukazuje, co se v daném období skutečně stalo." },
    ],
    tip: "Použij graf pro rychlé rozpoznání rytmu aktivity, ne jen jednotlivých špiček.",
  },
  {
    key: "top-posts",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Vývoj příspěvků",
    title: "Top 10 příspěvků",
    intro: "Tabulka ukazuje tvých 10 nejlepších příspěvků podle zvoleného sloupce.",
    cards: [
      { title: "Komentáře", text: "Zahrnují komentáře k příspěvku i k fotkám v příspěvku." },
      { title: "Lajky a tipy", text: "Obě hodnoty se sčítají za všechny fotky daného příspěvku." },
      { title: "Zobrazení", text: "Počet zobrazení se zatím nesbírá. Pro porovnání použij jiný sloupec." },
    ],
    tip: "Řaď tabulku podle metriky, která odpovídá tomu, co právě chceš pochopit.",
  },
  {
    key: "profile-visits",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Návštěvnost",
    title: "Návštěvy profilu",
    intro: "Graf ukazuje počet zobrazení tvé profilové karty za posledních 30 dní.",
    cards: [
      { title: "Vlastní návštěvy", text: "Zobrazení vlastního profilu se nepočítá." },
      { title: "Ochrana proti duplicitám", text: "Stejné zobrazení ze stejného prohlížeče se zapíše nejvýše jednou za 30 minut." },
    ],
    tip: "Sleduj spíš trend než jednotlivé dny; ten ukáže, jestli profil dlouhodobě získává pozornost.",
  },
  {
    key: "recent-visits",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Návštěvnost",
    title: "Poslední návštěvy",
    intro: "Seznam zobrazuje až 20 posledních návštěv tvého profilu.",
    cards: [
      { title: "Opakované návštěvy", text: "Stejný člověk se může v seznamu objevit víckrát. Celkový počet unikátních návštěvníků najdeš nahoře." },
      { title: "Kdo návštěvu uvidí", text: "Když navštívíš cizí profil, může se tvoje návštěva obdobně zobrazit jeho majiteli." },
    ],
  },
  {
    key: "today-rhythm",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Wellbeing / Lifestyle",
    title: "Dnešní rytmus",
    intro: "Souhrn dnešního wellbeing zápisu a jeho ovládání.",
    cards: [
      { title: "Rychlý přehled", text: "Nahoře vidíš energii, spánek, pohyb a tekutiny." },
      { title: "Viditelnost", text: "Nastavuješ ji pro celý dnešní zápis: Všichni, Kontakty nebo Soukromé." },
      { title: "Uložení", text: "Tlačítko uloží všechny vyplněné položky najednou. Hodnota --- znamená, že položku dnes nechceš vyplnit." },
    ],
    tip: "Výchozí viditelnost se bere z nastavení profilu, ale pro konkrétní den ji můžeš změnit.",
  },
  {
    key: "plans-habits",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Wellbeing / Lifestyle",
    title: "Plány a návyky",
    intro: "Dopředné nastavení pro spánek, pohyb, tekutiny a stravu.",
    cards: [
      { title: "Budoucí dny", text: "Na rozdíl od historie je možné upravovat i budoucí dny." },
      { title: "Ukládání", text: "Změny se ukládají až tlačítkem Uložit změny, aby tabulka nereagovala pomalu po každé položce." },
      { title: "Porovnání s realitou", text: "Když plánovaný den nastane, jeho plán se v historických grafech ukáže světle vedle skutečného zápisu." },
    ],
    tip: "Plán ti ukazuje záměr; historie pak ukáže, jak se skutečně podařil.",
  },
  {
    key: "challenge-stats",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Výzvy",
    title: "Moje výzvy",
    intro: "Statistika výzev pracuje s uloženými hodnotami konkrétní výzvy.",
    cards: [
      { title: "Co používá", text: "Startovní AW skóre, cílové AW skóre, termín, viditelnost a rozsah fotek." },
      { title: "Co nedělá", text: "AW skóre se nepočítá jinak; výzva jen porovnává hodnotu na začátku a na konci." },
    ],
    tip: "Čti výzvu jako měření cesty, ne jako nový způsob výpočtu AW.",
  },
  {
    key: "accuracy-trend",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Moje přesnost",
    title: "Přesnost tipů",
    intro: "Graf ukazuje, jak se v čase vyvíjí tvoje průměrná přesnost tipů.",
    cards: [
      { title: "Význam", text: "Vyšší procento znamená přesnější odhady věku." },
      { title: "Zdroj dat", text: "Graf vychází z denních souhrnů. Jednotlivé tipy proto nemají vlastní body." },
      { title: "Časový rozsah", text: "Pomocí volby nad grafem přepneš období, za které chceš přesnost porovnat." },
    ],
    tip: "Dropdownem nad grafem změníš časový rozsah.",
  },
  {
    key: "tip-count",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Moje přesnost",
    title: "Počet provedených tipů",
    intro: "Graf ukazuje, kolik tipů věku jsi provedl v daném období.",
    cards: [
      { title: "30 dní", text: "Každý sloupec představuje jeden den." },
      { title: "Roční pohled", text: "Data jsou po měsících." },
      { title: "Celoživotní pohled", text: "Data jsou po letech." },
    ],
    tip: "Použij graf pro rychlou kontrolu, kdy jsi byl v tipování nejaktivnější.",
  },
  {
    key: "aw-score-trend",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "AW skóre",
    title: "AW skóre trend",
    intro: "Graf ukazuje trend AW skóre v denním, týdenním nebo měsíčním pohledu.",
    cards: [
      { title: "Denní pohled", text: "Ukazuje dostupné denní hodnoty skóre." },
      { title: "Týdenní a měsíční pohled", text: "Průměrují dostupné hodnoty v daném období." },
    ],
    tip: "Použij ho pro sledování, jestli se tvůj AW výsledek dlouhodobě zlepšuje, zhoršuje nebo drží stabilně.",
  },
  {
    key: "aw-age-generations",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "AW věk",
    title: "AW věk podle generací",
    intro: "Tabulka ukazuje, na kolik let tě v průměru tipují jednotlivé generace.",
    cards: [
      { title: "Zdroj", text: "Počítá se z tipů na tvoje fotky podle data narození tipujícího." },
    ],
    tip: "Rozdíly mezi generacemi mohou ukázat, jak různé věkové skupiny čtou stejný obraz odlišně.",
  },
  {
    key: "top-aw-influence",
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "AW skóre",
    title: "Příspěvky s největším vlivem na AW",
    intro: "Přehled příspěvků podle dostupných údajů o fotkách a počtu tipů.",
    cards: [
      { title: "Jak vzniká", text: "Vychází z rozdílu průměrného AW věku a skutečného věku násobeného počtem tipů." },
      { title: "Důležité omezení", text: "Není to náhrada finálního oficiálního AW výpočtu." },
    ],
    tip: "Ber ho jako vodítko k interpretaci, ne jako konečný verdikt.",
  },
  {
    key: "image-report",
    sectionId: "safety",
    sectionTitle: "Bezpečí a ochrana soukromí",
    title: "Nahlášení fotky",
    intro: "Použij nahlášení, když fotka potřebuje kontrolu správcem.",
    cards: [
      { title: "Kdy hlásit", text: "Když je fotka nevhodná, porušuje pravidla nebo potřebuje posouzení." },
      { title: "Důvod", text: "Vyber nejbližší důvod a podle potřeby doplň komentář. U volby Ostatní je komentář povinný." },
      { title: "Co se stane potom", text: "Odesláním se fotka automaticky nemaže; nahlášení se předá ke kontrole správci." },
    ],
    tip: "Čím přesněji popíšeš problém, tím rychleji se dá správně posoudit.",
  },
  {
    key: "image-blur",
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Zakrytí částí fotky",
    intro: "Vybraná místa můžeš rozmazat před nahráním nebo při úpravě fotky.",
    cards: [
      { title: "Jak označit oblast", text: "Přetáhni přes místo, které chceš zakrýt. Podle potřeby označ další oblasti." },
      { title: "Kdy to použít", text: "Například pro zakrytí cizích obličejů nebo citlivých částí fotky." },
      { title: "Vrácení kroku", text: "Tlačítkem Krok zpět zrušíš poslední úpravu." },
    ],
    tip: "Zkontroluj náhled a stiskni Uložit úpravy. Potom dokonči uložení fotky nebo postu.",
  },
  ...contextHelp,
];

export function getHelpEntry(key?: string | null) {
  return helpCatalog.find((entry) => entry.key === key) ?? null;
}

export function getHelpEntriesForSection(sectionId: string) {
  return helpCatalog.filter((entry) => entry.sectionId === sectionId);
}

export function buildHelpHref(entry: HelpEntry) {
  const params = new URLSearchParams({ section: entry.sectionId, topic: entry.key });
  if (entry.groupTitle) params.set("group", entry.groupTitle);
  return `/help?${params.toString()}`;
}
