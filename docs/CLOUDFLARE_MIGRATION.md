# AgeWinners: migrace ze Supabase na Cloudflare

## Potvrzený cíl

- Jediný Cloudflare účet.
- Oddělené prostředky pro lokální experiment a pozdější online produkci.
- `agewinners-local`: vlastní Worker, D1 `agewinners-local`, R2 `aw-local` a vlastní tajné klíče.
- `agewinners-online`: vlastní Worker, D1 `agewinners-online`, R2 `aw-online` a vlastní tajné klíče.
- Aplikace na Cloudflare Workers, databáze v D1, fotografie v R2.
- Supabase Auth nahradit aplikační autentizací nad D1.
- V první datové migraci převést pouze AI účty a jejich související data.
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
- [ ] Přepsat registraci, přihlášení, odhlášení, obnovu hesla a sociální přihlášení.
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

### 6. Lokální cutover a pozdější online kopie

- [ ] Přepnout nejdřív pouze experimentální lokální verzi.
- [ ] Několik dní porovnávat chyby, výsledky a rychlost; Supabase zůstává jen pro čtení jako rollback.
- [ ] Teprve po schválení založit samostatné produkční D1/Worker prostředky ve stejném účtu.
- [ ] Pro online verzi založit samostatný R2 bucket `aw-online`; žádná zapisovací vazba online verze nesmí mířit na `aw-local`.
- [ ] Produkční přepnutí provést s posledním delta exportem a jasným rollback postupem.

## Co zůstává nyní beze změny

- Živý Supabase projekt, jeho Auth, data, migrace a RLS.
- Stávající R2 fotografie a veřejné adresy.
- Aktuální lokální spuštění přes `npm run dev`.
- Veškeré rozpracované změny v pracovním stromu.

## Hlavní rizika

- D1 nepodporuje PostgreSQL RLS ani PL/pgSQL; pouhé zkopírování tabulek by otevřelo bezpečnostní chyby.
- D1 má SQLite typy; pole, JSON, datumy a desetinné výpočty vyžadují přesný převod.
- Přihlašovací hesla nelze bezpečně převést bez kompatibilního ověření hashů; pro experimentální AI účty se použijí nové údaje.
- AW výpočty nesmějí přejít na běžná JavaScript čísla tam, kde by změna přesnosti ovlivnila výsledek.
- Jediný účet neznamená jednu databázi: lokální a online prostředí musejí mít oddělenou D1 databázi, Worker i tajné klíče.
