# Provozní kontrola Cloudflare D1 pro AgeWinners

## Produkční pozorování před vydáním

Wrangler Insights pro agewinners-online za klouzavých 24 hodin uváděl 111 spuštění headerCounts, celkem 4 619 565 čtení, průměr 41 617. Dále 109 343 volání pragma_table_info se 1 064 762 řádky a 2 426 volání sqlite_master s 570 346 řádky. První diagnostika měla jiné časové okno. D1 info ukázalo 9 498 404 čtení a 12 813 zápisů za posledních 24 hodin. Tyto hodnoty nelze zaměnit se zůstatkem denní kvóty účtu. Po vydání porovnat nová ID dotazů v Insights po celém dni za podobného provozu.

Kysely D1SqliteIntrospector v nainstalovaném adaptéru Better Auth generuje obě identické SQL věty. Nová instance autentizace je vázaná na požadavek. Na lokálním schématu jeden běh kontroly vyvolal 108 příkazů včetně 82 dotazů na pragma_table_info. Část nákladů může pocházet i z jiných klientů. Insights neidentifikuje původce všech volání. Kontrola verzovaných migrací nyní běží v deploy-check přes check-auth-schema.mjs. Relace, hesla, role a oprávnění se kontrolují nadále za běhu. Ruční odchylku produkčního schématu tento offline test neodhalí, před vydáním kontrolovat také stav migrací.

## Reprodukovatelná lokální měření

V checkoutu s historií spusť node scripts/cloudflare/benchmark-d1.cjs. Miniflare porovnává 82fab1e a aktuální kód s migrací 0014 na syntetické D1 se 3 účty, 100 posty, 400 fotografiemi, 530 tipy a 1 000 notifikacemi. Uživatel má 10 úplných a 90 částečných postů. Výpis uvádí meta.rows_read, meta.rows_written a počet příkazů, do dočasného adresáře ukládá plány EXPLAIN QUERY PLAN i odpovědi. Test porovnává obsah počítadel, stránky, detailu a metrik. Počet příkazů zahrnuje jen testovanou funkci, bez kontrol relace a přenosu médií.

| Operace | Čtení před | Čtení po | Úspora | Zápisy před → po |
| --- | ---: | ---: | ---: | ---: |
| Hlavička | 27 590 | 1 168 | 95,8 % | 0 → 0 |
| Moje tipy, 10 postů | 14 772 | 1 545 | 89,5 % | 0 → 0 |
| Konkrétní post | 4 547 | 104 | 97,7 % | 0 → 0 |
| Počet nepřečtených upozornění | 1 000 | 11 | 98,9 % | 0 → 0 |
| Kontrola schématu při požadavku | 1 011 | 0 | 100 % | 0 → 0 |
| Aktuální metriky uživatele bez vlastních fotek | 1 993 | 264 | 86,8 % | 0 → 0 |
| Feed | 15 732 | 14 793 | 6,0 % | 0 → 0 |
| Opakovaný syncLevels bez kandidáta na titul | 14 129 | 8 494 | 39,9 % | 4 → 0 |
| Vložení tipu včetně triggerů, bez následného syncLevels | 1 107 | 1 107 | 0 % | 10 → 12 |
| Vložení notifikace | 4 | 4 | 0 % | 2 → 4 |

### Plány a správnost

- Před úpravou se pro jednotlivé posty opakoval průchod tipy v aw_post_clock, pro notifikace byl nutný sken. Nový plán používá idx_age_guesses_guesser_image, aw_post_of_image a přímé vyhledání aw_deadlines přes INTEGER PRIMARY KEY. Úplnost ověří anti-join přes post_images_unique_post_image a aw_guess_image, verze je nejvyšší ID tipu na aktuálně viditelných fotkách. Zůstávají všechny kontroly blokací, viditelnosti, přístupů, aktivních účtů a verze přečtení. Potvrzení výsledku znovu ověřuje přístup ve stejném SQL jako zápis.
- Moje tipy stránkují před načtením detailů. Dotazy na alba, fotky a spojení obsluhují celou stránku. Při cíleném načtení začíná dotaz u postu a stále vyžaduje vlastní tip. Hromadné kontroly probíhají na serveru. Počet příkazů na testovací stránce klesl z 24 na 6. Při obsahu pro kontakty se přidá jedna dávka.
- Výpočet aktuálních metrik používá stejné váhy a rozsah aw_photos jako 0011. Filtr vlastníka se uplatní před agregací, test srovnává výsledek s aw_current. Při změně pohledu upravit i projekci v aw-metrics.ts. U statistik se seznamy ID přenášejí přes json_each. Historické grafy už omezují vlastníka a datum a sestavují řadu v paměti. Hledání podřetězce v profilu stále vyžaduje kontrolu textu. Index organizuje aktivní profily podle jména, nenahrazuje fulltext.
- Výpočet titulů běží ve stejné dávce. Pokud není aktivní ne-AI AgeLeader ani držitel titulu, není co přiznat či odebrat. Při existenci kandidáta se nákladný pohled vyhodnocuje dál. Historie a vzorky aktualizují jen změněné hodnoty. Plánovač běží každých 15 minut. Feed a aw_power nadále zpracovávají větší skupiny, EXPLAIN ukazuje průchod historií aktivity a nahranými snímky. Při dalším růstu zvážit přírůstkové agregace s přepočtem při retroaktivních změnách i expiraci oken. Nepoužívat časově neomezené předpočty oprávnění.
- Hlavička nesdílí stav mezi účty. Neposílá dotaz při každé změně cesty, reaguje na zobrazení výsledků, změny sítě a upozornění, návrat na kartu a vstup do sítě. Současné změny sloučí. Aktivní karta zachovává 90 s pro hlavičku a 60 s pro notifikace. Skryté karty omezují také Inspiraci, kontrolu odhalení a hlášení přítomnosti ve zprávách. Viditelná nečinná karta má dál náklady. Prázdný stav není zdrojem oprávnění.

### Migrace a návrat

0014 přidává aw_notification_count, aw_notification_recent, aw_latest_tip, aw_sample_expiry, aw_active_guesses, aw_posts_owner_recent, aw_comments_image, aw_comments_post, aw_requests_in, aw_requests_out, aw_profile_search a aw_thread_cursor. Indexy spotřebují prostor a zápisy při vytvoření i změnách dat. Žádné sloupce ani řádky se neodstraňují. Při návratu Workeru lze ponechat indexy. Odstranění nepotřebného indexu vyžaduje zvláštní ověřenou migraci. Při návratu na starý Worker se znovu objeví kontroly schématu u požadavků.

## Odhad kapacity, nikoliv produkční měření

Scénář pro dnešní objem dat předpokládá přibližně 2 miliony čtení denně na pozadí (96 běhů za den, odhad 21 tisíc na běh bez plné kontroly titulů podle předchozích Insights). Jedna návštěva denně na osobu, šest minut, jeden Feed, pět načtení hlavičky, jedna stránka tipů, šest kontrol notifikací, dvě uložení tipu včetně návazné synchronizace a rezerva na ostatní čtení. Rozpočtově 40 tisíc čtení na návštěvu, zhruba 40 zápisů plus denní údržba. Při velkém počtu vlastních fotek, dlouhých návštěvách, aktivních kandidátech na titul a růstu databáze může spotřeba výrazně vzrůst.

| Denně aktivní | Čtení za den | Zápisy z návštěv bez údržby |
| ---: | ---: | ---: |
| 10 | 2 400 000 | 400 |
| 100 | 6 000 000 | 4 000 |
| 1 000 | 42 000 000 | 40 000 |
| 10 000 | 402 000 000 | 400 000 |

[Cloudflare D1](https://developers.cloudflare.com/d1/platform/pricing/) uvádí pro Free 5 milionů čtení a 100 tisíc zápisů denně. Při opakované reálné spotřebě přes 70–80 % limitu nebo špičkách, které jej mohou vyčerpat, připravit změnu tarifu. Odhad uživatelů není spolehlivou hranicí. Tarif měnit jen po souhlasu vlastníka.

## Feed – místní porovnání proti 7ea96db

Spuštění z kořene repozitáře pomocí `node scripts/cloudflare/benchmark-feed.cjs` vyžaduje historii Git včetně 7ea96db. Miniflare načte migrace do 0014 a vytvoří 100 postů, 400 fotek, 130 tipů starých 6 dní a 400 tipů starých 110 dní. Ukládá EXPLAIN QUERY PLAN výběru a načtení karet do dočasné složky. Měření zahrnuje oba dotazy včetně náhodného výběru. Čísla se mezi běhy mohou mírně lišit.

| Scénář | Před | Po | Úspora čtení |
| --- | ---: | ---: | ---: |
| 1 autor, 2 karty | 14 804 | 7 292 | 50,7 % |
| 20 autorů, 10 karet | 16 753 | 8 926 | 46,7 % |
| 20 autorů, vše otipováno | 1 916 | 866 | 54,8 % |
| 20 autorů, žádná shoda tagu | 1 646 | 596 | 63,8 % |
| 20 autorů, pouze skryté, nic skryto | 2 455 | 20 | 99,2 % |

Všechny měřené dotazy měly nula zápisů. U dvou karet vzrostlo samotné načtení detailů z 11 na 13 čtení, u deseti kleslo ze 121 na 61. Dvojice postu a fotky se předávají jedním parametrem JSON. Výběr sdílí v rámci dotazu nedávné tipy, aktivitu autorů, skóre a preferované fotky. Autoři se dvěma vybranými fotkami se vynechají při losování. Prázdný filtr skrytých položek lze vyhodnotit hned u profilu.

Samostatných 16 porovnání s pevným časem v dotazu a deterministickým řazením ověřuje shodu výběru, skóre, pořadí a karet. Bez nové migrace a bez sdílení výsledků mezi uživateli. Náklady dále rostou s počtem kandidátů a aktivitou v síti. Po obnovení kvóty ověřit na běžném provozu přes D1 Insights. Čísla nezahrnují ostatní požadavky stránky.

## Automatické přepočty AW – prosinec 2026

Každých 15 minut kontroluje syncLevels v jedné transakci platnost výsledků. Nejbližší termín je minimum z půlnoci UTC, 90denního okna tipů a fotek, 360denního okna moderace, konce bonusu za pozvání a ochranné lhůty. Při přesné rovnosti se použijí původní podmínky SQL. Denní hranice pokryje narozeniny a pětileté okno. Změny vstupních dat i historie smažou značku. Změna historie může vyžadovat další úplný běh kvůli bodům za pozvání. Tituly, úklid a jednotlivé účty se kontrolují vždy.

Lokální node scripts/cloudflare/benchmark-levels.cjs měří stejné dotazy proti 750961b a ukládá plány SQL. node scripts/cloudflare/test-level-clock.cjs porovnává posuny času s vynuceným výpočtem. Při častých změnách může režie převážit. Návrat na předchozí Worker ponechá pomocné triggery aktivní, původní kód jejich stav nečte. Před opětovným zapnutím po změně logiky smazat řádek z aw_sync_clock.
