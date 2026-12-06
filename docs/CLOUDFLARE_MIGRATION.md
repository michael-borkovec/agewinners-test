# AgeWinners: migrace ze Supabase na Cloudflare

## Potvrzený cíl

- Jediný Cloudflare účet.
- Oddělené prostředky pro lokální experiment a pozdější online produkci.
- `agewinners-local`: vlastní Worker, D1 `agewinners-local`, R2 `aw-local` a vlastní tajné klíče.
- `agewinners-online`: vlastní Worker, D1 `agewinners-online`, R2 `aw-online` a vlastní tajné klíče.
- Aplikace na Cloudflare Workers, databáze v D1, fotografie v R2.
- Supabase Auth nahradit aplikační autentizací nad D1.
- Převést úplný aplikační export; přihlašovací údaje vytvářet pouze pro AI testovací účty,
  zatímco ostatní uživatelé si po zapojení e-mailu bezpečně nastaví nové heslo.
- Supabase ponechat beze změny jako zdroj a nouzový návrat, dokud neprojdou všechny kontroly.

## Zjištěný rozsah

- Next.js aplikace je podle `vinext check` kompatibilní z 86 %.
- Běžící web používá pouze podporované Next.js importy; hlášené CommonJS soubory jsou pomocné AI skripty mimo webový bundle.
- Nejméně 47 aplikačních tabulek.
- 61 souborů aplikace přímo používá Supabase.
- PostgreSQL schéma obsahuje desítky funkcí, triggerů a RLS pravidel. Ty nelze importovat do D1 a musejí se přepsat jako serverová API logika.

## Cílová architektura

1. `agewinners-local` Worker obslouží Next.js a serverové API.
2. Vazba `DB` míří na D1 databázi `agewinners-local`.
3. Vazba `PHOTOS` míří na již používaný R2 bucket.
4. Přihlášení a relace jsou uloženy v D1; identita se vždy odvozuje na serveru ze zabezpečené cookie.
5. Prohlížeč nikdy nedostane přímý univerzální přístup k D1.
6. Oprávnění odpovídající dnešnímu RLS kontroluje každá serverová operace.

## Bezpečné etapy a kontrolní brány

### 0. Inventura a kompatibilita

- [x] Ověřit kompatibilitu Next.js s Workers.
- [x] Sepsat závislosti na Supabase.
- [x] Připravit generátor návrhu D1 schématu.
- [x] Přihlásit Wrangler k vybranému Cloudflare účtu.

Brána: žádné cloudové ani zdrojové údaje se nemění.

### 1. Izolované Cloudflare prostředí

- [x] Založit prázdnou D1 `agewinners-local` v evropské lokaci.
- [x] Připravit vazbu na existující R2 bucket `aw-local` bez změny nebo mazání objektů.
- [x] Ověřit vinext sestavení a místní Worker preview bez veřejné produkční domény.
- [x] Vygenerovat typy Cloudflare vazeb.

Brána: lokální Next server i Supabase verze stále fungují jako dosud.

### 2. Schéma a autentizace

- [x] Převést strukturu PostgreSQL na místně ověřený návrh SQLite/D1.
- [ ] Ručně zkontrolovat typy, klíče, indexy a kontroly hodnot.
- [x] Vygenerovat přesné tabulky autentizace, distribuovaného rate limitu a bezpečných serverových relací a ověřit je v čerstvém místním D1 emulátoru.
- [x] Připnout Better Auth i jeho generátor na verzi 1.7.2 a připravit izolovaný endpoint bez přepnutí stávajícího přihlášení.
- [x] Vygenerovat a porovnat finální autentizační schéma z připnuté konfigurace Better Auth 1.7; hlavní D1 návrh nyní přímo vkládá tento výstup.
- [x] Odvozovat identitu pouze ze serverové cookie relace a zpřístupnit první chráněný endpoint vlastního profilu.
- [x] Ve výchozím experimentálním režimu zakázat veřejné vytváření účtů a odmítnout relaci účtu bez aktivního AI profilu.
- [~] Přepsat registraci, přihlášení, odhlášení, obnovu hesla a sociální přihlášení.
- [x] Pro AI účty vytvořit řízené přihlašovací údaje; heslové hashe Supabase se automaticky nepřenášejí.

Brána: automatické testy pro cizí účet, suspendovaný účet, správce a anonymního návštěvníka.

### 3. Datová migrace AI účtů

- [ ] Udělat čerstvou úplnou zálohu zdrojové databáze a seznamu R2 objektů.
- [x] Připravit soukromý lokální export jen účtů s `is_ai_test_user = true`.
- [x] Zahrnout jejich profily, příspěvky, fotografie, tipy, historii a vztahová data, která mají všechny osobní konce v migrované množině.
- [x] Zachovat UUID a číselná ID, aby zůstaly odkazy stabilní.
- [x] Ověřit import i hlavní počty v místním emulátoru D1; cloudová D1 zůstává prázdná.
- [ ] Po dokončení cílového schématu porovnat všechny počty a kontrolní součty ve vzdálené D1.

Brána: žádný záznam skutečného uživatele v experimentální D1.

Aktuální lokální export: 14 AI účtů, 188 příspěvků, 883 fotografií, 1 771 tipů a 264 historických bodů AW. Notifikace jsou zatím záměrně vynechané kvůli polymorfnímu odkazu na objekt; přihlašovací relace a ověřovací tokeny se nepřenášejí a historické identifikátory relací jsou nevratně anonymizované.

Kontrola autentizace 6. září 2026: schéma i 7 487 exportovaných řádků prošly v nové místní D1. Aktivní syntetický AI účet se přihlásil a přes chráněný endpoint `/api/cloudflare/profile/me` načetl pouze vlastní profil. Veřejná registrace skončila stavem `400` a v databázi nevytvořila žádný účet. Pozastavený účet nedostal novou relaci (`401`) a jeho dříve vydaná relace už neotevřela profil (`403`). Endpointy jsou oddělené pod `/api/cloudflare-auth` a `/api/cloudflare`, vyžadují výslovný přepínač `CLOUDFLARE_AUTH_ENABLED=true` a nejsou napojené na stávající přihlašovací obrazovku. Vzdálená D1 zůstává prázdná.

Kontrola čistého importu 7. září 2026: nový export před importem vynuluje pouze odvozené profilové a fotografické agregáty. Po aplikaci migrací `0001` a `0002` a vložení 1 771 jednotlivých tipů je D1 znovu sestavila bez zdvojení. Čerstvá místní databáze obsahovala 14 AI účtů, 188 příspěvků, 883 fotografií a všech 1 771 tipů; profilové i fotografické kontroly vrátily nula neshod. Vzdálená D1 nebyla změněna.

Lokální přístupy AI účtů se vytvářejí až po importu příkazem `npm run cf:seed-ai-logins`. Generátor používá stejný hashovací algoritmus jako Better Auth, zapisuje hesla a importní SQL výhradně do ignorované složky `cloudflare/d1/data/` a nikdy nepřenáší ani nemění hesla ze Supabase. Při opakovaném spuštění ponechá již vygenerovaná hesla; pro záměrnou změnu je k dispozici `npm run cf:seed-ai-logins -- --rotate`.

Kontrola lokálních AI přístupů 7. září 2026: v nové izolované emulaci D1 bylo po importu 14 AI profilů, 14 Better Auth přístupů, 188 příspěvků, 883 fotografií a 1 771 tipů. Přihlášení platného AI účtu v běžícím Workeru vrátilo `200`, vydalo dvě zabezpečené cookie a otevřelo pouze jeho vlastní profil (`200`). Chybné heslo bylo odmítnuto (`401`) a veřejná registrace zůstala zakázaná (`400`). Kontroly odvozených AW agregátů profilů i fotografií vrátily nula neshod. Worker byl po testu vypnut; vzdálená D1 ani Supabase nebyly změněny.

Kontrola úplného exportu 11. září 2026: soukromý, Gitem ignorovaný export vytvořený příkazem `npm run cf:export-production-data` obsahuje 18 účtů, 995 fotografií, 192 postů, 2 633 tipů, 310 bodů historie AW, 34 zpráv a 12 upozornění. Export zachovává všechny aplikační UUID a číselná ID, ale záměrně neobsahuje heslové hashe Supabase, relace ani účty OAuth poskytovatelů. Import do nové izolované lokální D1 prošel bez chyby; `npm run cf:verify-production-import` ověřil všech 54 exportovaných tabulek, nulové neshody počtů, nula osiřelých tipů a nula neshod agregátu `images.guesses_count`. Vzdálená D1, R2 a Supabase nebyly změněny.

Kontrola Workeru 11. září 2026: Worker sestavený přes `npm run build:vinext` běžel nad touto izolovanou úplnou D1 kopií. Nový testovací účet se úspěšně zaregistroval, dostal relaci Better Auth, automaticky vytvořený výchozí profil a načetl autentizovaný feed. Anonymní feed zůstal odmítnutý (`401`). Testovací Worker byl vypnut; testovací účty existují pouze v této jednorázové ověřovací kopii. Cloudflare sestavení navíc dostává fail-closed ochranu legacy Supabase klientů: neprovedená stará cesta se nemůže tiše připojit k Supabase. Běžící Next.js vývojový server tím není změněn.

Kontrola aktuálních AW metrik 12. září 2026: endpoint `/api/cloudflare/stats?action=aw-current` nyní počítá AW věk, podepsané normalizované AW skóre a průměrnou přesnost přímo z D1 zdrojových dat podle vzorce `signed_v2`; nezávisí jen na posledním importovaném bodu historie. Živý Worker test ověřil, že nový účet bez fotografií a tipů vrací pro všechny metriky `null`, nikoli chybné hodnoty `0`. Worker byl po testu vypnut; vzdálené prostředky ani Supabase nebyly změněny.

Kontrola veřejného profilu 12. září 2026: Cloudflare endpoint profilu používá pro AW souhrn stejný aktuální D1 výpočet. Souhrn se vydá pouze vlastníkovi, privilegovanému prohlížeči, nebo v souladu s kombinací `allow_age_visible` a nastavením viditelnosti věku (`everyone` / přijaté kontakty); v ostatních případech obě AW hodnoty vrací `null`. Tím se neopakuje dřívější únik zastaralé hodnoty z historie.

Aktualizace 12. září 2026: Cloudflare auth obsahuje ověření e-mailu, obnovu hesla, e-mailový magic link a Google/Microsoft OAuth. Transakční e-maily posílá serverově přes Resend HTTPS API, nikoliv přes Cloudflare Email Service. Worker vyžaduje tajnou proměnnou `RESEND_API_KEY` a proměnnou `RESEND_FROM_EMAIL`; bez obou selže bezpečně a žádný e-mail se nepokusí odeslat. Google a Microsoft se aktivují až po vložení jejich klientských údajů jako tajných proměnných Workeru. Pro bezplatný Resend tarif lze používat až 3 ověřené domény, 3 000 e-mailů za měsíc a 100 za den; je potřeba ověřit odesílací subdoménu (doporučeno `auth.agewinners.cz`) přes DNS v Cloudflare. Zdroj: https://resend.com/pricing a https://resend.com/docs/knowledge-base/cloudflare

Kontrola přechodu hesel 12. září 2026: Better Auth při úspěšném resetu hesla automaticky založí `credential` účet, pokud pro existující `auth_users` identitu ještě neexistuje. Import proto správně nepřenáší ani nenahrazuje Supabase hashe a čtyři ne-AI identity nepotřebují předem známé ani náhodné heslo. Po zprovoznění Resend si bezpečně nastaví vlastní heslo přes jednorázový resetovací odkaz; do té doby se nemění jejich původní Supabase Auth ani data.

Vzdálená datová migrace 12. září 2026: přihlášený účet Cloudflare má samostatnou D1 `agewinners-local` a R2 bucket `aw-local`. Na D1 byly aplikovány migrace `0001` až `0003` a kompletní soukromý export z 11. září. Vzdálené porovnání potvrdilo shodu všech 54 tabulek s exportním reportem, nula osiřelých tipů a nula neshod `images.guesses_count`. R2 se přenáší samostatným obnovitelným příkazem `npm run cf:import-remote-r2 -- --concurrency=6`; jeho Gitem ignorovaný report `output/cloudflare-r2-import/report.json` je jediným zdrojem stavu přenosu. Původní Supabase databáze ani původní R2 nejsou tímto krokem měněny.

Dokončení vzdálené mediální migrace 12. září 2026: do `aw-local` bylo přeneseno všech 2 776 jedinečných objektů (782 262 325 B) bez chyby; kontrolní stažení avataru, náhledu a plné fotografie z nového bucketu uspělo. Migrace `0004_private_avatar_storage.sql` přidala oddělený interní klíč avataru. Idempotentní příkaz `npm run cf:finalize-media-urls` pak přepsal 995 fotografií a avatarové odkazy na privátní cesty Workeru (`/api/cloudflare/media/...` a `/api/cloudflare/avatars/...`). Po kontrole zůstalo nula starých HTTP URL ve fotografiích, profilech, Better Auth obrázcích i avatarových snímcích komentářů. Šest historických AI avatarů, které používají náhled vlastní fotografie, směřuje na stejnou privátní cestu fotografie. Zdrojový Supabase projekt ani původní R2 tím nebyly změněny.

Kontrola vzdáleného Cloudflare Workeru 12. září 2026: sestavený Worker běžel lokálně na `localhost:3001` proti vzdálené D1 `agewinners-local` a R2 `aw-local`. Automatický AI smoke test ověřil: anonymní feed `401`, přihlášení `200`, chráněný profil `200`, feed `200`, privátní avatar `200` a privátní fotografii z feedu `200`. Test nepíše ani nevypisuje hesla; používá pouze ignorovaný AI credential soubor.

Lokální cutover 13. září 2026: po opakovaném úplném sestavení a kontrole bundlu bez odkazu na původní Supabase projekt byl výchozí příkaz `npm run dev` přepnut na Cloudflare Worker nad vzdálenou D1 `agewinners-local` a R2 `aw-local` na `http://localhost:3000`. Smoke test používá stejný port. Původní Next/Supabase server zůstává odděleně dostupný výhradně pro nouzový rollback přes `npm run dev:legacy`; není výchozí cestou.

Ověření lokálního cutoveru 13. září 2026: Better Auth byl sladěn na `http://localhost:3000` a lokální Worker byl po čistém sestavení spuštěn proti vzdálené D1/R2. Smoke test na výchozím portu prošel: veřejné auth stránky `200`, anonymní feed `401`, AI přihlášení `200`, chráněný profil `200`, feed `200`, soukromý avatar `200` a soukromá fotografie `200`. Ověřená Resend doména `auth.agewinners.cz` má omezený odesílací klíč uložený pouze jako ignorovaná lokální proměnná a Cloudflare Worker secret; jeho hodnota není součástí repozitáře ani této dokumentace.

Kontrola e-mailového toku 13. září 2026: reset hesla pro existující importovaný účet byl vyvolán z `http://localhost:3000/api/cloudflare-auth/request-password-reset`. Worker vrátil `200`; Resend u jednorázové zprávy „Obnova hesla pro AgeWinners“ potvrdil stav `Delivered`. Test použil resetovací odkaz pro localhost a nezměnil heslo ani data účtu.

Bezpečnostní kontrola Worker bundlu 12. září 2026: vinext pro Cloudflare nahrazuje historické `/api/*` cesty (mimo `/api/cloudflare/*` a `/api/cloudflare-auth/*`) odpovědí `410`; běžný Next.js rollback server se tím nemění. Ochrana zamezí sestavení kódu starých API tras, které by jinak do Workeru vložily URL a anonymní klíč původního Supabase projektu. Příkaz `npm run cf:verify-bundle` po každém `npm run build:vinext` kontroluje celý artefakt; aktuální kontrola 598 souborů nenašla URL projektu ani specifikátory SDK `@supabase/*`. Následný vzdálený Worker smoke test po této změně opět prošel (`401`, `200`, `200`, `200`, `200`, `200`).

### 4. Přepis databázové logiky

- [x] Feed a dávkování fotografií na serveru D1; přepojení klienta zůstává v etapě 5.
- [x] Tipování, neměnná váha tipu a přepočet agregátů.
- [ ] AW skóre, AW věk, Power score a historie přesně podle oficiální specifikace.
- [ ] Viditelnost, kontakty, blokace, odhalení autora a komentářová oprávnění.
- [ ] Notifikace, zprávy, výzvy, wellbeing a administrace.
- [ ] Náhrada realtime funkcí cíleným pollingem nebo Durable Objects tam, kde je to skutečně potřebné.

Brána: paritní testy vracejí pro stejné vstupy stejné výsledky jako PostgreSQL.

První chráněný zápis `/api/cloudflare/guesses` prošel místním testem: věk nad limitem byl uložen jako 116, první váha jako 0,6, duplicitní tip byl odmítnut a pokus změnit historickou váhu selhal. Současná viditelnost je v D1 vyhodnocena podle oficiálního zadání jako průnik oprávnění fotografie, postu a všech alb; syntetické soukromé album proto přístup správně zablokovalo. Dočasná testovací data byla po ověření odstraněna.

Kontrola feedu 7. září 2026: `/api/cloudflare/feed` a `feed-repository.ts` prošly cíleným ESLintem, úplným vinext sestavením i živým Worker testem nad izolovanou místní D1. Anonymní požadavek vrátil `401`; přihlášený účet dostal 10 různých fotografií v poměru 7 doporučených a 3 náhodné, nejvýše dvě od jednoho autora. Po dočasném tipu fotografie z další dávky zmizela. Dočasně skrytá fotografie nebyla v režimu `exclude` a jako jediná se objevila v režimu `only`. Testovací tip i skrytí byly odstraněny, agregáty se vrátily na nulu a Worker byl vypnut. Endpoint zatím není připojený k UI; celková paritní brána zůstává otevřená pro další moduly a end-to-end testy.

### 5. Přepojení klienta

- [ ] Nahradit přímé `supabase.from/rpc/auth` jednotnou interní API vrstvou.
- [ ] Zachovat uživatelské chování, texty, mobilní rozhraní a stávající R2 adresy.
- [ ] Odstranit Supabase balíčky a proměnné až po nulovém počtu použití v aplikaci.

Brána: kompletní uživatelské, mobilní, bezpečnostní a výkonové testování.

## Inventura pro úplné odstranění Supabase (11. září 2026)

Přímé importy Supabase stále zůstávají v 70 aplikačních souborech. Většina klientských modulů už má Cloudflare větev, ale samotná přítomnost fallbacku znamená, že balíček i proměnné Supabase nelze bezpečně odebrat.

1. **Hotové D1/Worker alternativy:** feed, fotografie a média, příspěvky, alba, tipy a reakce, komentáře, kontakty, zprávy, tipy, návštěvy profilu, upozornění, wellbeing, historie přihlášení, doporučení, reporty a většina administrace.
2. **Ještě ověřit end-to-end:** AW věk/skóre/Power score a historie, pravidla viditelnosti a odhalení, výzvy, administrativní hromadné akce, oznámení a chování na mobilu.
3. **Zbývající legacy cesty:** všechny adresáře `app/api/admin/*`, `app/api/*-reports/*`, `app/api/r2/storage`, serverové pomocníky a několik detailních profilových stránek stále přímo importují Supabase. Je nutné je buď přepsat na `/api/cloudflare/*`, nebo je odstranit až ve chvíli, kdy na ně žádný klient neodkazuje.
4. **Autentizace a e-mail:** implementace je připravená, ale potřebuje v Resend ověřit odesílací subdoménu `auth.agewinners.cz`, nastavit Worker secrets (`RESEND_API_KEY`, `BETTER_AUTH_SECRET`, OAuth client IDs/secrets) a odpovídající callback URL u Google/Microsoft. Hesla existujících skutečných uživatelů nelze ze Supabase bezpečně zkopírovat; po datové migraci dostanou jednorázový reset hesla nebo se použije ověřený externí účet.
5. **Datová brána:** před produkčním importem musí vzniknout nová, šifrovaně uložená záloha PostgreSQL a R2 manifest, poslední delta export včetně skutečných uživatelů a kontrolní součty pro každou tabulku a R2 objekt. Úplný lokální D1 export z 11. září 2026 už obsahuje všech 18 současných účtů; před cutoverem ho ale bude nutné vytvořit znovu, aby zachytil poslední změny.
6. **Odstranění:** teprve po paritních testech, přepnutí a ověření provozu se odeberou `@supabase/*`, `NEXT_PUBLIC_SUPABASE_URL`, anonymní klíč a service-role klíč. Do té doby zůstává Supabase jen jako zdrojová, neměněná záloha.

### 6. Lokální cutover a pozdější online kopie

- [ ] Přepnout nejdřív pouze experimentální lokální verzi.
- [ ] Několik dní porovnávat chyby, výsledky a rychlost; Supabase zůstává jen pro čtení jako rollback.
- [ ] Teprve po schválení založit samostatné produkční D1/Worker prostředky ve stejném účtu.
- [ ] Pro online verzi založit samostatný R2 bucket `aw-online`; žádná zapisovací vazba online verze nesmí mířit na `aw-local`.
- [ ] Produkční přepnutí provést s posledním delta exportem a jasným rollback postupem.

Podrobný, oddělený postup pro budoucí online kopii je v `docs/CLOUDFLARE_ONLINE_CUTOVER.md`. R2 importér přijímá `--bucket=<název>` a pro každý jiný bucket ukládá samostatný obnovitelný report; přenos do `aw-online` proto nemůže omylem navázat na dokončený report `aw-local`.

## Co zůstává nyní beze změny

- Živý Supabase projekt, jeho Auth, data, migrace a RLS.
- Stávající R2 fotografie a veřejné adresy.
- Nouzový rollback server přes `npm run dev:legacy` (nesmí se používat jako běžný lokální režim).
- Veškeré rozpracované změny v pracovním stromu.

## Hlavní rizika

- D1 nepodporuje PostgreSQL RLS ani PL/pgSQL; pouhé zkopírování tabulek by otevřelo bezpečnostní chyby.
- D1 má SQLite typy; pole, JSON, datumy a desetinné výpočty vyžadují přesný převod.
- Přihlašovací hesla nelze bezpečně převést bez kompatibilního ověření hashů; pro experimentální AI účty se použijí nové údaje.
- AW výpočty nesmějí přejít na běžná JavaScript čísla tam, kde by změna přesnosti ovlivnila výsledek.
- Jediný účet neznamená jednu databázi: lokální a online prostředí musejí mít oddělenou D1 databázi, Worker i tajné klíče.
