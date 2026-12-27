<!-- Provozní popis pro D1, předchozí návrh a budoucí možnosti. -->
# Sociální sítě v AgeWinners

## Implementace etap 1 až 5

Připraveno pro Cloudflare a D1. Vyžaduje migrace 0012 a 0013 v tomto pořadí před vydáním aplikace. Původní verze 6318489 zůstává v produkci do samostatného nasazení.

1. [AgeWinner](AGE_LEVELS.md) vyžaduje 120 dní stáří profilu. Bank iD ani sociální síť se nevyžaduje. Obě výsledkové cesty fungují bez externí identity. Přehled v Mém vývoji zobrazuje také soukromou historii jednotlivých úrovní od začátku měření.
2. V Můj profil → Sociální sítě je šest jednotlivě uložitelných odkazů. Uživatel nastaví publikum a přepne náhled mezi spojením a jiným členem. Nový odkaz je soukromý. Zadané jméno se převede na HTTPS adresu. Pro LinkedIn používat jméno nebo úplnou adresu včetně /in/. Neplatné původní adresy zůstanou v editoru k opravě. Veřejný profil ukazuje jen platné cíle a používá stejnou sadu ikon jako náhled.
3. V Můj profil → Profilová karta → AW pozvánky je upravitelný text, výběr zdroje, sdílení systémovou nabídkou, přímá nabídka WhatsApp a e-mailu, kopírování a QR kód ke stažení. Messenger a ostatní aplikace závisejí na nabídce zařízení. QR kód vzniká na zařízení pomocí qrcode.react a má vlastní zdroj qr. Služba cizího poskytovatele pro generování kódu se nepoužívá.
4. V pozvánkách je obrázková pozvánka. Můj vývoj → Power Score nabízí úroveň, aktuálně držený titul, dostupnou průměrnou přesnost a kladné zlepšení AW skóre proti doložené výchozí hodnotě. Používá se skutečné datum výchozího měření. Pokud není výchozí měření nebo zlepšení, možnost pokroku chybí. Výchozí úroveň vychází z členství. Titul je samostatná volba. Karta pozvánky má neutrální zelenou podobu. Název úrovně, barvy a geometrie W včetně souměrné čtyřcípé hvězdy jsou společné s odznakem. Používá se schválená varianta A. Místní export PNG má 1080 × 1350, 1080 × 1920 nebo 1200 × 628 px. Jméno a doprovodný osobní odkaz jsou dobrovolné. Soubor sám neobsahuje odkaz s kódem, fotografii, skutečný věk ani datum narození. Ukládání nebo odesílání vyžaduje akci uživatele.
5. Můj vývoj → AW pozvánky rozlišuje zdroj odkazu, orientační otevření, registrace a aktivace. Zdroj popisuje variantu odkazu. Nezjišťuje skutečnou aplikaci příjemce. Nepočítá se otevření nabídky sdílení. Otevření znamená zobrazení registračního formuláře ve viditelné kartě. Klient se pokusí započítat každou kombinaci kódu a zdroje jednou v rámci relace karty prohlížeče. Při blokovaném úložišti, skriptech nebo opakování požadavků může být počet nepřesný. Měření otevření nemá žádný vliv na bonus. Dřívější otevření nelze doplnit. Registrace bez zdroje jsou ve skupině Bez zdroje. Aktivace znamená alespoň jednu fotku a deset tipů, po vypršení bonusu se neztrácí. Power Score stále používá vlastní původní stropy a časové okno.

### Datové vazby a přístup

- D1 user_profile_contacts.social_audiences drží mapu s klíči instagram, facebook, linkedin, tiktok, youtube a x. Při převodu se převezme původní efektivní publikum. Dříve skrytý či chybějící profil má hodnotu private. Uložení každého odkazu aktualizuje jen tento odkaz a položku mapy. Příznak skrytí zůstává konzervativní pro starší čtečky. Web, e-mail a poznámka mají původní společné social_links_visibility plus své příznaky. Změny této skupiny už nepřepisují jednotlivé sítě.
- Server kontroluje vlastníka přes přihlášenou relaci, povolenou síť, adresu a hodnotu viditelnosti. Blokace v obou směrech skryje kontakty. Veřejná odpověď neobsahuje soukromou mapu ani nepovolené adresy. Privilegované čtení zachovává přístup k údajům pro spojení, bez přístupu k soukromým odkazům ostatních.
- Parametr src se přenese z /ref/{slug} do registrace. Zachovává se všech 6 až 10 písmen. Původní osmiznakový ořez poškozoval delší kódy. Do dokončení registrace zůstane poslední odkaz v místním úložišti prohlížeče. Po úspěchu se vymaže. API přijímá jen známé zdroje. referral_opens agreguje pouze vlastníka pozvánky, zdroj a počet. referrals.invite_source používá existující jedinečný řádek příjemce. Opakování nepřepisuje první registraci. Zdroj z odkazu není důkaz platné registrace.
- Nepřidáváme přihlášení k sítím, přístup k adresářům, historii účtu ani automatickou publikaci. Externí tipovací výzva je odložená.

### Kontroly vydání

Spustit node scripts/cloudflare/test-inspiration.mjs včetně test-social.mjs, test-contracts.mjs a produkční sestavení. Před nasazením ověřit migrace a bod obnovy. Pro případ návratu zachovat nové sloupce a počty. Starý editor neumí rozlišit nové publikum. Před jeho obnovením ověřit, že přepnutí skupinové viditelnosti nezveřejní žádný soukromý odkaz. Zvlášť zkontrolovat dopad obnovení původního pravidla Bank iD na tituly.

---

## Původní produktový návrh a další možnosti

Další text je návrhový podklad. Výše uvedený seznam určuje skutečný rozsah implementace.

## Co může udělat člen AW

Klára ukáže svůj Instagram jen spojením, LinkedIn všem přihlášeným členům a Facebook si ponechá pro sebe. Na svém telefonu může poslat kamarádce pozvánku přes libovolnou podporovanou aplikaci, i když na AW nemá vyplněný žádný odkaz. Až pokud bude chtít dokazovat, že určitý profil ovládá, povolí konkrétní síti předat identifikátor účtu. Žádný z těchto kroků nepovolí čtení zpráv, import přátel ani zveřejnění příspěvku.

## Výchozí stav ve verzi 6318489

- [Editor](../app/profile/social/page.tsx) ukládá šest ručně zadaných adres. Kontrola URL nerozlišuje doménu sítě. Samotné @jméno nezpracuje jako odkaz na správný profil. Komentář souboru o samostatném skrývání polí neodpovídá dnešnímu ovládání.
- [Soukromí](../app/profile/privacy/page.tsx) má jedinou volbu pro skupinu. [Vlastní profil](../app/api/cloudflare/profile/me/route.ts) při změně skupiny přepisuje příznaky skrytí všech šesti sítí. [Server profilu](../app/api/cloudflare/profiles/%5BuserId%5D/route.ts) stejnou skupinou omezuje také web, veřejný e-mail a kontaktní poznámku. Jednotlivé příznaky mohou údaje dále skrýt. Profil vyžaduje přihlášení.
- [Profil jiného člena](../app/users/%5BuserId%5D/page.tsx) a [Jak mě vidí ostatní](../app/profile/as-seen/page.tsx) mají vlastní zobrazení odkazů. Obě místa musí respektovat stejná pravidla. [AW pozvánky](../components/AwInvitesCard.tsx) už umějí zkopírovat osobní odkaz a text. Adresa používá /ref/{slug}.

## 1. Moje profily

V mobilu ukázat nejprve přidané sítě. Řádek obsahuje název, zkrácenou adresu, volbu publika a Upravit. Zbytek nabídnout pod Přidat síť. Na desktopu přidat vedle editoru přepínač náhledu pro spojení a jiného člena. V hlavičce ponechat nápovědu jako první akci. Detaily vlastníka nikdy neukazovat u dosud anonymního postu ani v odkazech, obrázcích a náhledech před odhalením.

| Síť | Příklad vstupu | Doporučené první využití |
|---|---|---|
| Instagram | @klara nebo instagram.com/klara | Osobní profil, obrázek do příběhu |
| Facebook | facebook.com/klara nebo profil s číselným ID | Profil, odkaz na pozvánku, Messenger přes nabídku telefonu |
| TikTok | @klara nebo tiktok.com/@klara | Profil tvůrce, karta ke stažení |
| YouTube | youtube.com/@klara nebo /channel/… | Odkaz na kanál autora z Inspirace po odhalení |
| LinkedIn | linkedin.com/in/klara | Profesní profil, karta o dosažené úrovni |
| X | @klara nebo x.com/klara | Krátký text s odkazem |

Přijímat uživatelské jméno pouze u jednoznačných formátů. Klient i server ověří HTTPS, konkrétní doménu a cestu profilu, vyloučí odkazy na přesměrování, příspěvky a zkracovače. Odstranit měřicí parametry, ponechat nutné ID profilu. Před uložením nabídnout otevření výsledku. Externí stránku otevírat bez předání adresy navštívené stránky AW. Neplatný starý odkaz vrátit majiteli k opravě. Uložení jiné sítě nesmí starý údaj odstranit.

**Soukromí.** Každý odkaz má Jen já, Moje spojení nebo Všichni v AW. Nový odkaz začne jako Jen já. Původní kontakty při převodu ponechat maximálně v dosavadní viditelnosti. Skrytý údaj vždy začíná jako Jen já. Zachovat stávající pravidla rolí a blokací. Nastavení Soukromí má odkazovat na tentýž editor. Případná hromadná změna musí předem vyjmenovat dotčené sítě. Web, e-mail a poznámka se spravují odděleně. Změna publika u Instagramu se jich nesmí dotknout. Neodesílat skrytou URL do prohlížeče čtenáře.

## 2. Sdílení bez připojení účtu

| Kde začít | Co lze odeslat | Cíl příjemce |
|---|---|---|
| Moje pozvánky | „Máš dobrý odhad na věk? Zkus si první tip.“ | Existující osobní pozvánka nebo obecná stránka AW |
| Můj vývoj | Výsledek za zvolené období s volitelným rozdílem AW skóre v procentních bodech | Obecná stránka nebo dobrovolně osobní pozvánka |
| Statistiky a oznámení | Dosažená úroveň nebo získání titulu s datem | Vysvětlení úrovně, případně pozvánka |
| Inspirace | Odkaz na článek, který smí příjemce otevřít | Článek po kontrole přístupu, jinak neutrální vstup |

Uživatel zvolí kartu, její formát a údaje. Doporučené formáty jsou na výšku 4∶5 a příběh 9∶16. Standardně vynechat jméno, portrét, skutečný věk, datum narození, přesné skóre a osobní odkaz. Výchozí nastavení nikdy nerozšíří viditelnost původního postu. Každé sdílení ukáže finální náhled obsahu i cílovou adresu. Mimo AW již příjemce může uložit kopii.

Prohlížeč předá kartu či odkaz po kliknutí do [systémové nabídky sdílení](https://developer.mozilla.org/en-US/docs/Web/API/Web_Share_API). Cíl vybírá uživatel. Pokud obrázek a odkaz nejdou přenést společně, nabídnout Uložit obrázek a Kopírovat text s odkazem zvlášť. Nezaručovat otevření konkrétní aplikace ani klikací odkaz v obrázku. Nepočítat otevření nabídky jako zveřejnění. Pro obrázek stačí místní generování bez další veřejné kopie na serveru.

**Pozvánky.** Zachovat jediný systém AW. Za kliknutí, sdílení, sledující ani připojení se body nepřidělují. Bonus vzniká teprve existující aktivací pozvaného člena. V přehledu rozlišit přípravu karty, otevření odkazu, registraci a aktivaci. Případný zdroj odvodit z varianty odkazu, bez jmen příjemců a čtení kontaktů. Náhled odkazu nesmí aktivovat pozvánku. Pozvánka na obecnou stránku neslibuje tip na fotku konkrétního člena.

**Pozdější možnost „Tipni si můj věk“.** Tuto výzvu oddělit od běžné pozvánky. Příjemce z přítelovy sítě může znát jeho věk, proto by tipy z takto distribuované výzvy zkreslily soutěž. Navrhuji oddělenou hru mimo AW skóre a bez posunu odhalení postů. Nejprve jen ukázková AI fotka. U vlastní fotky vyžadovat výslovný souhlas autora s publikací mimo AW a možnost zrušit odkaz. Nesmí se tím zpřístupnit původní album, komentáře ani profil. Změna výpočtů není schválena.

## 3. Propojené účty až podle zájmu

- Do připojení jít jen s konkrétním užitkem. Pro ručně zadaný odkaz a sdílení karty není potřeba registrace aplikace u sítí. Propojení přes poskytovatele může prokázat přístup k účtu. Věk ani shodu osoby na fotografii tím AW nepotvrzuje.
- [Facebook](https://developers.facebook.com/documentation/development/permissions) má oprávnění omezená účelem. Nenavrhuji požadovat narozeniny, seznam přátel ani jejich počet. [Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login) cílí na profesionální účty. Osobnímu profilu ponechat odkaz. [LinkedIn](https://learn.microsoft.com/en-us/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2) rozlišuje přihlášení a ověření identity. Neoznačovat ručně zadanou URL za potvrzenou jen proto, že uživatel připojil některý účet.
- Pro autory stojí za pilot porovnání [kanálu YouTube](https://developers.google.com/youtube/data/reference/rest/v3/channels/list?hl=en) nebo [profilu TikTok](https://developers.tiktok.com/doc/display-api-get-started) s údaji od poskytovatele. Pokud nelze ovládaný účet jednoznačně přiřadit k odkazu, žádné veřejné potvrzení nezobrazovat. X ponechat u odkazu. Před pilotem ověřit aktuální podmínky a potřebná schválení každého poskytovatele.
- Uživatel předem uvidí účel a rozsah. Získat jen technické ID a údaje nutné pro srovnání. Stav propojení je soukromý. Propojení nezakládá přihlášení do AW. Bez samostatného souhlasu neměnit jméno, fotografii, obsah ani publikum. Pro jednorázovou kontrolu neuchovávat přístupový token déle, než je nutné. Při změně odkazu, odvolání oprávnění či odpojení odstranit vazbu na původní potvrzení. Ručně zadaný odkaz lze ponechat. Zrušení účtu AW odstraní i vazby.
- Import fotek bych odložil. Datum publikace na sociální síti nemusí být datem pořízení a filtr může ovlivnit tipy. Nepřenášet žádnou fotku automaticky do soutěže. Zájem o vyhledání přátel nejdřív řešit přes osobní pozvánku nebo QR kód.

## Pořadí a ověření

1. Připravit samostatné nastavení viditelnosti a náhled, ověřit převod stávajících oprávnění pro vlastníka, spojení, jiného člena, blokovaný a anonymní přístup. Otestovat výjimky privilegovaných rolí a změnu stavu spojení.
2. Přidat sdílení k existujícím pozvánkám a dvě osobní karty. Ověřit mobil i desktop, zrušené sdílení, zákaz přístupu ke schránce, neplatný odkaz a duplicitní aktivaci. Hlavní ukazatel je počet aktivovaných pozvaných členů na 100 členů, kteří pozvánku připravili.
3. O skutečném připojení rozhodnout podle počtu přidaných odkazů, zájmu členů a dostupných oprávnění. Vybrat jednu síť pro pilot a vyhodnotit dokončená propojení, odpojení a přínos pro autora před rozšířením.
