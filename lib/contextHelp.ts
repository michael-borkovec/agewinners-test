/**
 * Shared help for account, publishing and detail views.
 * Entries appear in both HelpIconButton and the public help center.
 */
import type { HelpEntry } from "./helpCatalog";

export const contextHelp = [
  {
    key: "login" as const,
    sectionId: "account",
    sectionTitle: "Účet a přihlášení",
    title: "Přihlášení",
    intro: "Použij stejný způsob přihlášení jako při založení účtu.",
    cards: [
      { title: "E-mail a heslo", text: "Zkontroluj e-mail a případné překlepy. Pokud jsi účet založil přes přihlašovací službu, použij její tlačítko." },
      { title: "Když se přihlášení nedaří", text: "Po registraci e-mailem nejdřív otevři potvrzovací odkaz. Zapomenuté heslo si můžeš obnovit pod formulářem." },
    ],
  },
  {
    key: "register" as const,
    sectionId: "account",
    sectionTitle: "Účet a přihlášení",
    title: "Registrace",
    intro: "Vyber si přihlášení přes nabízenou službu nebo vyplň e-mailový formulář.",
    cards: [
      { title: "Datum narození", text: "Zadej skutečné datum. AW ho potřebuje k určení věku na fotkách a později ho v profilu sám nezměníš." },
      { title: "Potvrzení e-mailu", text: "Po registraci e-mailem otevři odkaz ve zprávě. Když zprávu nevidíš, zkontroluj také spam a správnost adresy." },
    ],
  },
  {
    key: "recover" as const,
    sectionId: "account",
    sectionTitle: "Účet a přihlášení",
    title: "Obnova hesla",
    intro: "Zadej e-mail, který používáš pro přihlášení do AW.",
    cards: [
      { title: "Kde hledat odkaz", text: "Po odeslání zkontroluj doručenou poštu i spam. Odkaz pro změnu hesla otevři jen ty." },
      { title: "Přihlášení přes jinou službu", text: "Pokud používáš tlačítko přihlašovací služby, vrať se k němu na přihlašovací stránce." },
    ],
  },
  {
    key: "reset" as const,
    sectionId: "account",
    sectionTitle: "Účet a přihlášení",
    title: "Nastavení nového hesla",
    intro: "Otevři stránku přes odkaz ze zprávy o obnově hesla.",
    cards: [
      { title: "Nové heslo", text: "Zadej stejné nové heslo do obou polí a změnu potvrď." },
      { title: "Neplatný odkaz", text: "Vrať se k přihlášení, požádej znovu o obnovu hesla a použij nejnovější zprávu." },
    ],
  },
  {
    key: "start" as const,
    sectionId: "account",
    sectionTitle: "Účet a přihlášení",
    title: "První nastavení",
    intro: "Před pokračováním zkontroluj datum narození a vyber, kdo uvidí nový obsah.",
    cards: [
      { title: "Datum narození", text: "Používá se pro určení věku v době pořízení fotky. Před potvrzením zkontroluj také rok." },
      { title: "Soukromí", text: "Výchozí viditelnost vyber zvlášť pro posty, alba a fotky. Nastavení můžeš později zkontrolovat v soukromí profilu." },
    ],
  },
  {
    key: "articles" as const,
    sectionId: "inspiration",
    sectionTitle: "Inspirace",
    title: "Výběr článků",
    intro: "V Inspiraci najdeš příběhy s fotkami i články, ve kterých můžeš tipovat věk.",
    cards: [
      { title: "Výběr", text: "Vyber záložku a téma. Název článku otevře jeho detail. Při prohlížení článků jednoho autora se k ostatním vrátíš přes Zrušit filtr." },
      { title: "Po přihlášení", text: "Uložené články najdeš v záložce Uložené. Vlastní článek začneš tlačítkem Napsat." },
    ],
  },
  {
    key: "reading" as const,
    sectionId: "inspiration",
    sectionTitle: "Inspirace",
    title: "Čtení a tipování",
    intro: "U některých článků se po tipování zpřístupní celý příběh, u jiných jen skryté pasáže.",
    cards: [
      { title: "Jak potvrdit tipy", text: "U každé fotky zadej celý věk od 16 do 116 let. Zelená fajfka potvrdí všechny odhady najednou." },
      { title: "Kdy se text odkryje", text: "U článku zjistíš, jestli se obsah odemkne hned po tipování, nebo později. Pokud se nabízí připomínka e-mailem, vyber ji před potvrzením tipů." },
    ],
  },
  {
    key: "writing" as const,
    sectionId: "inspiration",
    sectionTitle: "Inspirace",
    title: "Nová inspirace",
    intro: "Napiš název a úvod a vyber jedno až tři témata.",
    cards: [
      { title: "1. Vyber čtenáře a formu", text: "V poli Kdo může číst nastav okruh čtenářů. Celý článek je bez tipování. Skrývač schová jen vybrané pasáže. Pokud chceš skrýt celý příběh, vyber Upoutávka → tipování → článek." },
      { title: "2. Připrav úvod", text: "Nadpis, upoutávku a úvodní fotku uvidí čtenáři už před tipem. Zkontroluj, zda věk neprozradí třeba letopočet na dortu. Úvodní fotku můžeš změnit nebo odebrat pod náhledem." },
      { title: "3. Použij Skrývač", text: "V článku označ třeba „15 let“ a stiskni Skrýt označená slova do odhalení. Potvrď prázdné pole pro zámek nebo napiš „několik let“. Postup můžeš zopakovat pro další části textu." },
      { title: "4. Ověř skrytá místa", text: "Zápis [[15 let|několik let]] ukáže před odhalením jen „několik let“. Rozbal Náhled před odhalením pod textem. Pro zrušení skrytí přepiš celý zápis včetně závorek na „15 let“." },
      { title: "5. Přidej fotky k tipování", text: "Pro oba režimy s tipováním vyber 1 až 6 vlastních fotek mimo běžný feed. U každé vyplň datum pořízení, ze kterého AW vypočítá věk. Chybný snímek odeber pod náhledem a přidej jiný." },
      { title: "6. Zkontroluj podpis a odhalení", text: "Vyber, zda čtenáři uvidí tvoje jméno už před odhalením. U veřejného článku bez propojeného postu můžeš zvolit odhalení hned po všech tipech. Související běžný post se zobrazí až po standardní lhůtě AW." },
      { title: "Koncept a zveřejnění", text: "Přes Uložit koncept můžeš práci přerušit. Až bude text i výběr fotek hotový, zvol Publikovat." },
    ],
  },
  {
    key: "new-post" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Přidat nový post",
    intro: "Vyber fotky a u každé zkontroluj datum pořízení. Podle něj AW určí věk na snímku.",
    cards: [
      { title: "Více fotek", text: "Pokud vznikly ve stejný den, můžeš datum první fotky použít pro všechny. Výjimky uprav jednotlivě." },
      { title: "Před zveřejněním", text: "Zkontroluj viditelnost postu, fotek a případného alba. Tagy usnadní hledání. Delší vyprávění můžeš připojit jako příběh." },
    ],
  },
  {
    key: "edit-post" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Editovat post",
    intro: "Tady můžeš změnit název a text postu.",
    cards: [
      { title: "Uložení", text: "Po úpravě změny ulož. Zavřením okna bez uložení se změny neprojeví." },
      { title: "Jednotlivé fotky", text: "Datum pořízení nebo tagy upravíš v editaci konkrétní fotky." },
    ],
  },
  {
    key: "story" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Příběh k postu",
    intro: "Příběhem můžeš doplnit okolnosti, za kterých fotky vznikly.",
    cards: [
      { title: "Co přidat", text: "Napiš text, vyber obrázky nebo použij obojí. Samotný prázdný příběh nelze přidat." },
      { title: "Před potvrzením", text: "Zkontroluj text a obrázky. K postu s příběhem tady další příběh nepřidáš." },
    ],
  },
  {
    key: "edit-photo" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Editace fotky",
    intro: "Zkontroluj datum pořízení, označení fotky a případné citlivé detaily.",
    cards: [
      { title: "Datum a tagy", text: "Použij datum vzniku snímku. Vybrané tagy ti pomohou fotku později vyhledat." },
      { title: "Zakrytí detailů", text: "V editoru označ místa, která chceš zakrýt. Po návratu zkontroluj náhled a potvrď úpravy tlačítkem Uložit." },
    ],
  },
  {
    key: "gallery" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Prohlížení fotek",
    intro: "Mezi snímky přecházej šipkami na obrazovce nebo na klávesnici.",
    cards: [
      { title: "Na telefonu", text: "Při základním zvětšení přejdi na další fotku tahem do strany. Počítadlo ukazuje pořadí snímku." },
      { title: "Přiblížení", text: "Tlačítka plus a minus mění zvětšení. Křížkem nebo klávesou Escape se vrátíš na původní stránku." },
    ],
  },
  {
    key: "reactions" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Reakce na fotku",
    intro: "Přehled patří k právě vybrané fotce.",
    cards: [
      { title: "Výběr reakce", text: "Vyber symbol reakce nad seznamem a podívej se, kdo ji použil." },
      { title: "Zpět k fotce", text: "Zavřením seznamu se vrátíš k postu. Výběrem záložky žádnou reakci nepřidáváš." },
    ],
  },
  {
    key: "guesses" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Tipy na fotku",
    intro: "Tady najdeš jednotlivé odhady věku pro konkrétní snímek.",
    cards: [
      { title: "Jednotlivé odhady", text: "Číslo u tipu je věk, který člověk odhadl na této fotce. Souhrnný výsledek hledej u fotky." },
      { title: "Anonymita", text: "U anonymního tipu uvidíš hodnotu a čas, jméno tipujícího zůstane skryté." },
    ],
  },
  {
    key: "photos" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Moje fotky a věkové tipy",
    intro: "V záložkách můžeš přepínat mezi fotkami, alby, posty a vlastními tipy.",
    cards: [
      { title: "Hledání", text: "Nejdřív vyber, jestli hledáš jednotlivý snímek, nebo skupinu fotek. Zkontroluj i nastavené řazení." },
      { title: "Prázdný přehled", text: "Vlastní fotky přidáš přes nový post. V záložce s tipy hledej své odhady u fotek ostatních." },
    ],
  },
  {
    key: "photo-history" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Vývoj fotky",
    intro: "Porovnej odhady ostatních s výsledkem AW pro jedinou fotku.",
    cards: [
      { title: "Čtení výsledků", text: "Věk na snímku se vztahuje ke dni jeho pořízení. Jednotlivé odhady se mohou od výsledku AW lišit." },
      { title: "Když chybí výsledek", text: "Pomlčku nečti jako nulový věk. Zkontroluj, zda už má fotka tipy a vyplněné datum." },
    ],
  },
  {
    key: "album-detail" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Detail alba",
    intro: "Tady najdeš fotky zařazené do vybraného alba.",
    cards: [
      { title: "Jak se zorientovat", text: "Název nahoře patří celému albu. Údaje u jednotlivých snímků se vztahují vždy k dané fotce." },
      { title: "Zpět na přehled", text: "Pro výběr jiné skupiny snímků se vrať na přehled alb." },
    ],
  },
  {
    key: "post-detail" as const,
    sectionId: "my-posts",
    sectionTitle: "Moje posty",
    title: "Detail postu",
    intro: "Přehled seskupuje fotky z jednoho příspěvku.",
    cards: [
      { title: "Časové údaje", text: "Datum vytvoření postu se může lišit od data pořízení jednotlivých snímků." },
      { title: "Zpět na přehled", text: "Chceš-li porovnat fotky z jiného příspěvku, vrať se na přehled postů." },
    ],
  },
  {
    key: "member" as const,
    sectionId: "network",
    sectionTitle: "Moje síť",
    title: "Profil uživatele",
    intro: "Na profilu vidíš údaje a obsah, které s tebou uživatel sdílí.",
    cards: [
      { title: "Kontakt", text: "Nabídka akcí závisí na vašem vztahu. Sledování je jednostranné, spojení vyžaduje souhlas druhé strany." },
      { title: "Další obsah", text: "Odkaz Články v Inspiraci otevře výběr podle autora. Obsah, ke kterému nemáš přístup, se nemusí zobrazit." },
    ],
  },
  {
    key: "shared-challenge" as const,
    sectionId: "changes",
    sectionTitle: "Moje alba",
    title: "Detail výzvy",
    intro: "U názvu výzvy najdeš jejího autora, termín a viditelnost.",
    cards: [
      { title: "Start a cíl", text: "Start je uložená hodnota AW skóre na začátku výzvy. Cíl udává, kam se chce autor dostat." },
      { title: "Průběh", text: "Pod hodnotami najdeš zprávu o průběhu a případný vzkaz autora. Samotný cíl ještě neznamená dosažený výsledek." },
    ],
  },
  {
    key: "notification-settings" as const,
    sectionId: "notifications",
    sectionTitle: "Upozornění",
    title: "Nastavení upozornění",
    intro: "Zvol, o kterých změnách v síti a u fotek chceš dostávat upozornění.",
    cards: [
      { title: "Co můžeš nastavit", text: "Samostatně můžeš upravit žádosti, změny spojení a sledování i komentáře a odpovědi u fotek." },
      { title: "Jak změny potvrdit", text: "Po nastavení přepínačů stiskni Uložit. Pouhé zavření okna změny neuloží." },
    ],
  },
  {
    key: "compose" as const,
    sectionId: "messages",
    sectionTitle: "Zprávy",
    title: "Nová zpráva",
    intro: "Vyber příjemce ze svých spojení.",
    cards: [
      { title: "Hledání", text: "Napiš část jména nebo bio. Vyhledávání zúží seznam kontaktů. Pro návrat k celému seznamu smaž hledaný text." },
      { title: "Když někoho nenajdeš", text: "V části Moje síť zkontroluj, zda už jste ve spojení. Samotné sledování nestačí." },
    ],
  },
  {
    key: "change" as const,
    sectionId: "changes",
    sectionTitle: "Moje alba",
    title: "Vytvoření a úprava změny",
    intro: "Změna seskupuje posty a fotky, na kterých chceš ukázat svůj vývoj.",
    cards: [
      { title: "Při vytvoření", text: "Vyplň název, doplň popis a vyber viditelnost. Když změnu vytváříš, mysli i na to, komu ji chceš ukázat." },
      { title: "Při úpravě", text: "Můžeš přepsat název a popis nebo vybrat posty k odebrání ze změny. Před uložením výběr zkontroluj." },
    ],
  },
  {
    key: "edit-challenge" as const,
    sectionId: "changes",
    sectionTitle: "Moje alba",
    title: "Úprava výzvy",
    intro: "U aktivní výzvy můžeš změnit název, viditelnost nebo prodloužit termín.",
    cards: [
      { title: "Co zůstane stejné", text: "Výchozí AW skóre, cíl a původní termín zůstávají zachované. Při vytvoření tagu zkontroluj, zda se zároveň nemění výběr fotek." },
      { title: "Před uložením", text: "Zkontroluj zvlášť viditelnost výzvy a osobního cíle. Nový termín nesmí být dřívější než současný." },
    ],
  },
  {
    key: "report" as const,
    sectionId: "safety",
    sectionTitle: "Bezpečí a ochrana soukromí",
    title: "Nahlášení obsahu",
    intro: "Odesláním hlášení upozorníš správce na konkrétní problém.",
    cards: [
      { title: "Co nahlásit", text: "Zkontroluj, jestli hlásíš komentář, celý post nebo konverzaci. U konverzace upřesni, které zprávy se hlášení týká." },
      { title: "Jak popsat problém", text: "Vyber nejbližší důvod. U volby Ostatní je komentář povinný. Stručně popiš, co se stalo, a vynech zbytečné osobní údaje." },
    ],
  },
  {
    key: "wellbeing-history" as const,
    sectionId: "stats",
    sectionTitle: "Můj vývoj",
    groupTitle: "Wellbeing / Lifestyle",
    title: "Historie",
    intro: "Přehled ukazuje uložené denní záznamy. V části Editace můžeš zpětně upravit jednotlivé dny.",
    cards: [
      { title: "Jak číst grafy", text: "Náladu a energii sleduj na stupnici do deseti. Spánek je v hodinách, pohyb v minutách a tekutiny v litrech. U stravy se řiď popisky pod grafem." },
      { title: "Plán a skutečnost", text: "Světlejší odstín u spánku, pohybu, tekutin a stravy ukazuje plán. Chybějící zápis neznamená nulovou hodnotu." },
      { title: "Oprava záznamu", text: "Přepni na Editaci, zvol měsíc a najdi příslušný den. Při hromadné úpravě nejdřív zkontroluj, které dny máš vybrané." },
    ],
  },
] satisfies HelpEntry[];

export type ContextHelpKey = (typeof contextHelp)[number]["key"];
