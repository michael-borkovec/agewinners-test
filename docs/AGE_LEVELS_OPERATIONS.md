<!-- Doplněk pravidel pro provoz AgeWinners na Workers a D1. -->
# Úrovně a časování v provozu

[Produktová pravidla](AGE_LEVELS.md) obsahují vzorce, příklady a hranice. Tento dokument popisuje změny dat, veřejné výstupy a podmínky vydání.

## Data

- 0009 přidává my_tip_result_views. Ukládá verzi zhlédnutého výsledku podle účtu a postu. Nelze zpětně určit, které karty uživatel opravdu viděl. Staré odhalené posty bez záznamu se proto mohou zobrazit jako nové.
- 0010 přidává aw_rules, aw_members, aw_periods, aw_samples, aw_history_v2, aw_verification, aw_bank_requests a aw_deadlines. Pohled aw_power používá přesnost tipů podle vzorce min(100, max(0, 100 × (1 − absolutní chyba / max(věk − 16, 116 − věk)))). Pro pozvánky se použije poslední dostupná hodnota, přednost má při shodě data nová řada. Do Power Score se nezapočítává titul ani AW skóre.
- 0011 přidává pohledy aw_photos, aw_current, aw_evidence a aw_chances. Nezapisuje do zdrojových fotek ani do vah tipů. Přepočet věku pro graf používá datum jednotlivého bodu. Historické záznamy ve staré metodice zůstávají oddělené. Nová denní řada začíná nasazením. Dlouhodobý graf lze odvodit z datovaných fotek, nikoli z něj prokazovat tehdejší počet hlasů.
- Čas se vyhodnocuje v UTC. Denní řádek aw_samples se průběžně aktualizuje. Po roce se přestane používat a odstraní se. Pětileté okno fotek je nezávislé. Neplatný či chybějící věk nebo nedostatečná historie nepřiznají pokrok.

## Průběh

- lib/cloudflare/levels.ts v dávce D1 přepočítá úroveň, uloží podklady a určí titul. Přepočet probíhá po uložení tipu, při načtení osobního přehledu a přes plánovač v cloudflare/inspiration-worker.ts každých 15 minut. Ostatní změny, včetně nastavení a vypršení platnosti, se mohou na veřejném profilu projevit až v následujícím cyklu. Výpadek výpočtu neznamená ukončení titulu.
- Změny úrovně, začátek ochranné lhůty, získání a ztrátu titulu zapisují triggery D1 do notifications. První inicializace úrovně neposílá hromadná upozornění. Při změně výsledkové cesty bez přerušení zůstává jedna perioda s původním důvodem. Zveřejnění období a součtu měsíců je vypnuté do souhlasu majitele.
- Zobrazení odznaku A zajišťuje components/AgeBadge.tsx. Soukromé podmínky včetně stáří účtu ukazuje components/AgeProgress.tsx z /api/cloudflare/levels. Do veřejného profilu se předává úroveň, příznak titulu a případně zveřejněná období. Anonymní karta ve Feedu odznak neukazuje.
- V Administraci v části Ostatní nastavení mění admin meze z lib/aw/level-rules.ts. Server kontroluje oprávnění, původ požadavku, rozsahy a pořadí hodnot. Změny mají dopad i na stávající členy, nikoli na již uložené termíny odhalení. Strop za fotografie může omezit součet, nejvýše na 40. Hranice pilotu lze doladit bez vydání Workeru.

## Feed, odhalení a Moje tipy

- Výběr v lib/cloudflare/feed-repository.ts používá nejvýše 7 preferovaných fotek v dávce. Zbytek je náhodný, maximálně dvě od jednoho autora, výsledné pořadí se promíchá. Skóre preference při výchozím nastavení tvoří 35 % Power Score (omezeno od nuly do dvojnásobku hranice AgeLeader a přepočteno na 0 až 1), 25 % poměr poskytnutých a přijatých tipů, 20 % nedostatek tipů do 30, 10 % aktuálnost do 14 dní a 10 % rozmanitost (v preferované části konstantní). Zvýšení váhy Power Score ubírá ze společného 60% podílu s přínosem. Platí jen pro povolené kandidáty. Žádné body za mladší vzhled ani další bonus za titul.
- Trigger aw_guess_clock uloží termín podle účinné úrovně v okamžiku tipu včetně právě vloženého tipu. Pohled aw_post_clock čeká na všechny nemoderované, nepozastavené fotky postu a použije uložený termín posledního tipu. Nová fotka bez tipu brání odhalení. Role s výjimkou nadále vidí výsledky ihned. Vlastníci mohou spravovat komentáře. Běžnému tipujícímu server vydá výsledky, autora a komentáře až po odhalení a kontrole práv.
- Pro staré tipy migrace uchová původní 24hodinový termín identity a původní globální lhůtu obsahu platnou při migraci. Pokud uživatel dokončí post novým tipem, použije se jeho nový společný termín. U neúplných postů nyní nelze odhalit výsledek jen uplynutím času. Články v Inspiraci si ponechávají samostatná pravidla. Odkaz na běžný post kontroluje jeho vlastní odhalení.
- hooks/useTipResultViews.ts sleduje přehled a galerii. Vyžaduje viditelnou kartu prohlížeče, alespoň polovinu bloku a nezakrytý střed po dobu alespoň sekundy. Server kontroluje přístup, termín a verzi výsledku. Jedna verze se počítá jednou, včetně více fotek. Vynulování počtu návštěvou stránky je vypnuté.

## Délka členství od migrace 0012

Migrace 0012_agewinner_membership.sql nastaví dosavadních 90 dní na 120 v řádku aw_rules. Zachová individuální změny správce odlišné od původní hodnoty. Před vydáním ověřit min_account_days = 120 a min_tracking_days = 90. Stáří se počítá od user_profiles.created_at, po celých 24 hodinách. Power Score i výchozí odstup měření pokroku mají nadále 90 dní. Při změně nastavení správce upravit i výchozí údaj v nápovědě.

Nejdřív provést migraci, pak vydat aplikaci. syncLevels přebírá výsledek route z aw_chances přímo. Obě cesty fungují bez ověření Bank iD a bez údajů ze sociálních sítí. Po vydání může nejbližší přepočet přidělit titul již způsobilým členům a poslat upozornění. Vrácení starého kódu by při dalším přepočtu bez Bank iD uzavřelo nová období, proto před návratem prověřit držitele. Historii nemazat.

## Bank iD jako neaktivní možnost do budoucna

Následující postup popisuje dřívější přípravu. Ponechat poskytovatele bez konfigurace. Zapojení do podmínek titulu by vyžadovalo nové rozhodnutí i změnu kódu.

Používá se [OpenID Connect podle dokumentace Bank iD](https://developer.bankid.cz/docs/apis_sep) s [rozsahem data narození](https://developer.bankid.cz/docs/high_level_overview). V produkci je třeba registrovat webového klienta pro authorization code, PKCE S256, client_secret_post a JSON UserInfo. Nastavit přesné návratové URL s cestou /api/cloudflare/levels/bank na obou HTTPS doménách AW. Registrované údaje BANKID_CLIENT_ID, BANKID_CLIENT_SECRET a BANKID_ISSUER patří do nastavení Workeru mimo Git. Zkontrolovat shodu issuer s OIDC discovery před aktivací. Povolený produkční host je oidc.bankid.cz.

Server ověřuje relaci, podmínky, jednorázový stav s desetiminutovou platností, nonce, podpis, vydavatele, publikum, shodu subjektu a přesné datum. Záznam ověření obsahuje účet, čas a jedinečnou pseudonymní referenci. Změna data narození ruší ověření. Doklady ani tokeny se neukládají. Bez konfigurace ani při chybě nevzniká ověření. Dokud poskytovatel nepovolí konkrétního klienta a neprojde ověření od začátku do konce, považovat integraci za neaktivní.

## Historický postup pro vydání 0009 až 0011

1. Výchozí verze ca220110fabf19aa5b4c2491d1ac3a8a7b346931, Worker 6e12869d-ee88-4b4f-bd85-89c1eda4a898. Načíst aktuální vzdálenou větev a nasazení. Při souběžné změně znovu porovnat.
2. V čistém archivu zveřejněného commitu nastavit AW_ONLINE_BUILD=1 a spustit npm run build:vinext. Ověřit název, obě domény a vazbu DB v dist/server/wrangler.json. Spustit kontrolu vydání a Wrangler dry-run. Testy scripts/cloudflare/test-inspiration.mjs používají pouze paměťovou SQLite.
3. Před změnou produkční D1 ověřit seznam migrací a zaznamenat bod Time Travel mimo Git. Použít jen uvedené přírůstkové migrace. Ověřit pohledy a poté nasadit Worker s SHA commitu. Prověřit obě domény a ověřit plánovaný přepočet.
4. Při problému vrátit Worker na výchozí verzi. Tabulky kvůli návratu nemazat. Starý Worker nepoužívá nové pohledy, ale triggery D1 zůstávají aktivní. Při problému s ukládáním tipů samostatně prověřit trigger aw_guess_clock. Obnova celé databáze může přepsat pozdější aktivitu. Před ní zastavit zápisy a zajistit zálohu následných změn.

## Dokončení tipování v sekci Moje tipy

Moje tipy nabízejí zbývající dostupné fotky pouze u nedokončených postů. API kontroluje oprávnění a vrací jejich ID bez věku a identity. Po uložení tipu se načte aktuální stav postu ze serveru. Dokud server nevrátí čas odhalení, klient jej neodhaduje. Odpočet je informativní, o přístupu rozhoduje server.
