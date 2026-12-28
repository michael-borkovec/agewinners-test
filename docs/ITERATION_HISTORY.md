\# AgeWinners – Iteration History



This file contains only recent iterations needed for current project context.



Rules:

\- Keep exact iteration numbering

\- Preserve recent development history

\- Remove old iterations that no longer help current implementation

\- Use this file mainly for continuity and AWend iteration numbering







Iteration 021



Feature: User activity statistics (50 dní)



Files affected:



lib/api/stats.ts



app/profile/stats/page.tsx



SQL RPC aw\_user\_activity\_50\_days



Description:

Implementována tabulka aktivity uživatele za posledních 50 dní:



login



počet fotek



počet alb



počet postů



počet hodnocení



Zobrazení pouze dnů:



kdy byl login



nebo existuje aktivita



Important notes:



dny bez loginu se nezobrazují



optimalizováno pro přehlednost (žádné „nulové spam řádky“)



Iteration 022



Feature: Fix SQL struktury pro activity + schema alignment



Files affected:



SQL (RPC funkce)



Description:

Oprava neexistujících tabulek/sloupců:



user\_sessions → odstraněno



user\_id → nahrazeno správnými:



images.uploader\_user\_id



posts.author\_user\_id



albums.owner\_user\_id



Important notes:



sjednocení naming konvencí



kompatibilní s reálnou DB strukturou



Iteration 023



Feature: AW score normalization fix (UI)



Files affected:



MyStatsSummary.tsx



app/profile/stats/page.tsx



Description:

Oprava zobrazení AW skóre:



místo 106 % → +6 %



místo 94 % → -6 %



Important notes:



backend zůstal beze změny



UI interpretuje hodnotu relativně ke 100



Iteration 024



Feature: AW age computation fix (5-year rolling window)



Files affected:



SQL: get\_my\_aw\_age\_current



SQL: get\_my\_aw\_age\_trajectory



Description:

Změna logiky AW věku:



počítá se pouze z fotek v okně posledních 5 let



historické body používají sliding window



Important notes:



zásadní fix — řeší extrémní hodnoty (např. AW 24 vs real 60)



sjednocení s definicí „current AW“



Iteration 025



Feature: Trajectory graph (AW age over time)



Files affected:



AwAgeTrajectoryChart.tsx



lib/api/stats.ts



SQL: get\_my\_aw\_age\_trajectory



Description:

Implementován trajectory graf:



AW věk v čase



skutečný věk jako referenční čára



Pohledy:



50 dní (dny)



1 rok (týdny)



celý život (roky)



Important notes:



rolling window 5 let



správná časová rekonstrukce AW věku



Iteration 026



Feature: Continuous real age line (fix křivky)



Files affected:



AwAgeTrajectoryChart.tsx



SQL: get\_my\_aw\_age\_trajectory



Description:

Oprava černé čáry (real age):



místo skoků → plynulý věk (decimal)



výpočet přes epoch / 365.25



Important notes:



řeší „křivou čáru“ problém



odpovídá reálnému stárnutí



Iteration 027



Feature: Trajectory segmentation + logic refinement



Files affected:



AwAgeTrajectoryChart.tsx



SQL



Description:

Zpřesnění logiky podle specifikace:



50 dní → horizontální čára



1 rok → mírně rostoucí



life → lineární od 16 let



Important notes:



zjednodušení UX



lepší interpretace grafu



Iteration 028



Feature: Add 10-year trajectory view



Files affected:



AwAgeTrajectoryChart.tsx



lib/api/stats.ts



SQL: get\_my\_aw\_age\_trajectory



Description:

Nový pohled:



➡️ Posledních 10 let



granularita: měsíce



Important notes:



kompromis mezi detailností a výkonem



vhodné pro „aging trend“



Iteration 029



Feature: Tooltip semantic feedback (younger / older)



Files affected:



AwAgeTrajectoryChart.tsx



Description:

Tooltip nyní obsahuje interpretaci:



„vypadáš mladší“



„vypadáš starší“



„vypadáš přesně na svůj věk“



Important notes:



první krok k UX vysvětlení AW



zvyšuje srozumitelnost pro usera



Iterace 30 — Přechod na nový model alb



Feature / change: album už není svázané s jedním postem ani jedním rokem, ale funguje jako kolekce postů přes post\_albums

Files affected:



components/NewPostForm.tsx

components/PostCard.tsx

app/my-posts/page.tsx

lib/api/albums.ts

lib/api/posts.ts

lib/api/myTips.ts



Short description:



zrušena podmínka „stejný rok“

zrušena logika „album z jednoho postu“

album nově funguje jako značka / kolekce nad více posty

vazba album ↔ post je přes post\_albums



Important notes:



albums.description potvrzeno jako existující

album může mít 0 postů

nová privacy logika:

post mimo album → post.visibility

post v albu → album.visibility

Iterace 31 — UI pro přidání postu do alba



Feature / change: nový způsob přiřazení postu do alba při publikaci i u existujícího postu

Files affected:



components/NewPostForm.tsx

components/PostCard.tsx



Short description:



staré „Vytvořit album z postu“ nahrazeno akcí Přidat post do alba

přidán dialog:

seznam existujících alb uživatele

možnost vytvořit nové album pro tento post

nové album obsahuje:

název

popis



Important notes:



změna se týká jak nového postu, tak existujícího postu v Moje posty

stará logika omezení podle roku odstraněna

Iterace 32 — Založení stránky „Moje alba“



Feature / change: nová stránka pro přehled a správu alb

Files affected:



app/my-albums/page.tsx

lib/api/albums.ts



Short description:



přidána route my-albums

stránka zobrazuje alba aktuálního uživatele

v rámci alba se renderují jeho posty



Important notes:



data se načítají přes getAlbumsWithPosts()

výstup musí obsahovat album → posty → fotky

Iterace 33 — Robustní načítání album → posty → fotky



Feature / change: stabilní loader alb s navázanými posty a obrázky

Files affected:



lib/api/albums.ts



Short description:



getAlbumsWithPosts() přepsáno na vícefázové načítání:

albums

post\_albums

posts

user\_profiles

post\_images

images

data se skládají v TypeScriptu



Important notes:



záměrně se nepoužívá hluboký nested select

touto iterací se opravilo, že my-albums někdy ukazovalo jen alba bez postů

Iterace 34 — Mazání a editace alb



Feature / change: rozšíření správy alb na stránce Moje alba

Files affected:



app/my-albums/page.tsx

lib/api/albums.ts

components/PostCard.tsx



Short description:



přidáno mazání alba ve dvou režimech:

smazat jen album

smazat album i posty

přidána editace alba:

změna názvu

změna popisu

odebrání vybraných postů z alba

přidán prop hideAlbumBadge do PostCard



Important notes:



v my-albums se už nemá znovu opakovat badge s názvem alba uvnitř každého postu

tlačítko Smazat album přestylováno na zelené

Iterace 35 — Sjednocení detailu fotky ve statistikách



Feature / change: detail fotky otevřené z bodu v grafu

Files affected:



components/stats/RealVsGuessedScatter.tsx



Short description:



detail fotky po kliknutí na bod v grafu nyní používá jednotný box:

Skutečný věk

AW věk

AW skóre

datum převedeno do českého formátu



Important notes:



Foto #ID je globální ID fotky z tabulky images

finální specifikace pro statistiky je:

Skutečný věk

AW věk

AW skóre

Iterace 36 — Sjednocení zobrazení vlastních fotek v „Moje posty“ a „Moje alba“



Feature / change: stejné info boxy u vlastních fotek jako ve statistikách

Files affected:



components/PostCard.tsx

app/my-albums/page.tsx



Short description:



u vlastních fotek se zobrazuje:

Skutečný věk

AW věk

AW skóre

stejný box je vidět:

už v náhledu fotky

i při maximalizaci



Important notes:



týká se vlastních fotek v Moje posty a Moje alba

layout byl sjednocen podle vizuálu ze statistik

Iterace 37 — Přestavba myTips na nový album/post model



Feature / change: Moje tipy používají nový model alb a effective visibility

Files affected:



lib/api/myTips.ts

app/my-tips/page.tsx



Short description:



myTips už nepoužívají starou image-level visibility logiku

loadMyTipPosts() používá:

mimo album → post.visibility

v albu → album.visibility

do dat pro fotku doplněn i AW věk



Important notes:



zachována reveal logika

zachovány komentáře

zachovány filtry a layout

Iterace 38 — Finální úprava „Moje tipy“



Feature / change: finální info box a zoom detail v Moje tipy

Files affected:



app/my-tips/page.tsx

lib/api/myTips.ts



Short description:



u fotek v Moje tipy se zobrazuje:

Skutečný věk

AW věk

Můj tip

při maximalizaci fotky se navíc zobrazuje:

datum tipu ve formátu DD. MM. RRRR

ID fotky



Important notes:



Moje tipy se tímto záměrně liší od vlastních fotek:

vlastní fotky → AW skóre

moje tipy → Můj tip

Iterace 39 — Wellbeing deník: strava, historie, privacy a plány

Feature / change: rozšíření `/stats?section=wellbeing` o detailnější denní zápisy a dlouhodobé plány

Files affected:

app/stats/page.tsx
app/profile/privacy/page.tsx
lib/api/wellbeing.ts
lib/api/userProfiles.ts
components/stats/StatsMiniChart.tsx
types/db.ts
supabase/migrations/20260420_wellbeing_food_privacy_and_plans.sql
docs/DATABASE.md

Short description:

graf „Nálada v čase“ přejmenován na „Nálada“

spánek a pohyb jsou samostatné grafy

voda se zapisuje a zobrazuje v litrech po 0,5 l

přidána strava: množství + typ stravy s barevným grafem

přidána jedna volba viditelnosti pro celý denní wellbeing zápis: Všichni / Kontakty / Soukromé

přidána výchozí wellbeing privacy volba do `/profile/privacy`, výchozí hodnota je Všichni

přidána měsíční tabulka detailu a editace historie s hromadnou editací

„Návyky“ nahrazeny sekcí „Plány a návyky“ pro spánek, pohyb, vodu a stravu

Important notes:

vyžaduje aplikovat novou Supabase migraci

nová plánovací tabulka má owner-only RLS
Iterace 40 — Pořadové číslo registrace uživatele

Feature / change: přesné a trvalé pořadí registrace uživatelů od 1 výš

Files affected:

supabase/migrations/20260423_user_registration_numbers.sql
docs/DATABASE.md
docs/ITERATION_HISTORY.md
types/db.ts
lib/api/userProfiles.ts

Short description:

přidána DB evidence přesného pořadí registrace podle `auth.users.created_at`

nová pomocná tabulka `user_registration_orders` je source of truth

`user_profiles.registration_number` zrcadlí toto číslo pro snadné čtení z app vrstvy

staré účty se backfillují deterministicky podle času registrace a `auth.users.id`

Important notes:

noví uživatelé dostávají pořadové číslo automaticky při vzniku auth účtu

řešení není závislé na tom, kdy se poprvé vytvoří nebo doplní řádek v `user_profiles`

Iterace 41 — Gamifikační feed algoritmus v1

Feature / change: feed kandidátních fotek používá backendový výběr 7 preferovaných + 3 náhodných fotek s vazbou na Power score

Files affected:

supabase/migrations/20260509_gamified_feed_batch.sql
lib/api/posts.ts
app/page.tsx
docs/DATABASE.md
docs/ITERATION_HISTORY.md

Short description:

přidána RPC `get_gamified_feed_image_batch`

feed filtruje cizí, netipované, viditelné a neskryté fotky na backendu

`feed_score` kombinuje contribution score, Power score, under-tipped score, recency a diversity

dávka má limit 10 fotek a max 2 fotky od stejného autora

Power score slouží jen jako prioritizační signál feedu, nemění AW věk ani váhu tipů

Important notes:

aktivní album kontext používá `post_albums`, ne legacy `posts.album_id`

dokud není migrace aplikovaná v Supabase, frontend umí spadnout na původní loader

Iterace 42 — Sjednocení AW výpočtů s oficiální specifikací

Feature / change: přesnost tipů, snapshot váhy, AW agregace a přesnostní část Power skóre používají pravidla ze `zakladni logika-5-prehledne.odt`

Files affected:

supabase/migrations/20260622000200_align_aw_calculations_with_spec.sql
lib/api/stats.ts
docs/DATABASE.md
docs/ITERATION_HISTORY.md

Short description:

přidána kanonická DB funkce `aw_guess_accuracy`

nový tip ukládá Bayesovskou váhu vypočtenou před započtením tipu

`weight_at_guess` je po uložení neměnný

agregáty tipaře a fotografie se opravují ze zdrojových tipů

profilové AW metriky váží každou fotku součtem vah jejích tipů a používají pětileté okno podle `taken_at`

Power skóre v aplikaci používá nové RPC `get_my_power_score_v2`

hlavní profilové metriky používají nové RPC `get_my_aw_metrics_v2`

feedová přesnost byla sjednocena s normalizovanou AW přesností

Important notes:

historické hodnoty `age_guesses.weight_at_guess` se záměrně nepřepisují

migrace opraví pouze odvozené, znovu vypočitatelné agregáty

vyžaduje aplikovat novou Supabase migraci

Iterace 43 — Obnovení historie přihlášení

Feature / change: skutečné login události jsou znovu evidované a zobrazené v denní aktivitě

Files affected:

supabase/migrations/20260622000100_login_history.sql
lib/api/loginHistory.ts
components/AuthShell.tsx
lib/api/stats.ts
app/stats/page.tsx
docs/DATABASE.md
docs/FILE_STRUCTURE.md
docs/ITERATION_HISTORY.md

Short description:

přidána tabulka `user_login_events` s owner-only RLS

jedna Supabase auth session vytvoří nejvýše jednu login událost

reload, více záložek ani refresh tokenu nevytváří duplicitní přihlášení

50denní aktivita znovu obsahuje sloupec Přihlášení

historické dny s prokazatelnou akcí se backfillují jako `historical_activity`

Important notes:

dny, kdy se uživatel pouze přihlásil a neprovedl žádnou akci, nelze zpětně rekonstruovat

budoucí přihlášení se zapisují přesným časem jako `auth_session`

Iterace 44 — Samostatná statistika historie přihlášení

Feature / change: nové menu a tabulka historie přihlášení pod Návštěvností

Files affected:

supabase/migrations/20260624000100_login_history_stats.sql
lib/api/loginHistory.ts
components/LeftSidebar.tsx
app/stats/page.tsx
app/help/page.tsx
lib/helpCatalog.ts
docs/DATABASE.md
docs/FILE_STRUCTURE.md
docs/ITERATION_HISTORY.md

Short description:

přidána samostatná sekce `login-history` pod položku Návštěvnost

pohled Posledních 50 dní zobrazuje datum, přesné časy přihlášení a denní aktivitu

pohled Poslední rok agreguje přihlášení, tipy, posty a komentáře po týdnech

pohled Celý život agreguje stejná data po letech

všechny časové hranice a časy používají `Europe/Prague`

Important notes:

v denním pohledu je jeden řádek za den a případná vícenásobná přihlášení jsou uvedena jako seznam časů

týdenní a roční pohled místo přesných časů uvádějí počet přihlášení

Iterace 45 — Sloučení historie přihlášení do Aktivity

Feature / change: samostatná Historie přihlášení nahrazena novou rozšířenou sekcí Aktivita

Files affected:

supabase/migrations/20260624000200_activity_login_stats.sql
lib/api/loginHistory.ts
components/LeftSidebar.tsx
app/stats/page.tsx
app/help/page.tsx
lib/helpCatalog.ts
docs/DATABASE.md
docs/FILE_STRUCTURE.md
docs/ITERATION_HISTORY.md

Short description:

odstraněna samostatná menu položka Historie přihlášení

URL `/stats?section=activity` nyní zobrazuje přihlášení a aktivitu v režimech 50 dní, poslední rok a celý život

do nové tabulky vráceny původní sloupce Fotky, Posty, Komentáře, Tipy a dané/získané lajky

denní pohled ukazuje přesné časy přihlášení, týdenní a roční pohled počet přihlášení

Important notes:

sloupce lajků komentářů zůstávají zachované a na prostředí bez tabulky `comment_likes` vracejí nulu

původní samostatná 50denní tabulka Aktivity už se nepoužívá

Iterace 46 — Zrychlení admin upozornění

Feature / change: omezení duplicitních a souběžných požadavků na admin/moderátor upozornění

Files affected:

components/AuthShell.tsx
lib/api/adminAlerts.ts
app/api/admin/alerts/route.ts
docs/FILE_STRUCTURE.md
docs/ITERATION_HISTORY.md

Short description:

odstraněno druhé identické počáteční načtení upozornění v AuthShell

polling globálního badge změněn z 15 na 60 sekund

událost `aw-notifications-changed` nyní zachovává aktivní session

souběžná klientská volání `/api/admin/alerts` sdílejí jeden probíhající požadavek

účast administrátora v konverzacích se na serveru načítá pouze jednou a jednotlivé skupiny upozornění se zpracují souběžně

Important notes:

význam badge, role, oprávnění a RLS zůstávají beze změny

produkční build Next.js 16.1.6 prošel včetně TypeScript kontroly a generování 55 stránek

Supabase CLI je stále nutné přihlásit účtem s oprávněním k projektu `khcagyptelikhvfcvfdt` a teprve poté auditovat a aplikovat chybějící AW migraci

Iterace 47 — Stabilizace refreshů, výkonu a AW výpočtů

Feature / change: odstranění zbytečných auth refetch řetězců, sjednocení AW škály se specifikací a zrychlení lokálního vývoje

Files affected:

components/AuthShell.tsx
app/profile/albums/[albumId]/page.tsx
app/profile/posts/[postId]/page.tsx
app/profile/photos/page.tsx
app/profile/photos/[imageId]/page.tsx
app/profile/photos/albums/[albumId]/page.tsx
app/profile/photos/posts/[postId]/page.tsx
lib/api/stats.ts
lib/aw/score.ts
app/users/[userId]/page.tsx
app/profile/as-seen/page.tsx
app/stats/page.tsx
components/stats/StatsHistoryModal.tsx
components/stats/RealVsGuessedScatter.tsx
components/PostCard.tsx
components/HelpIconButton.tsx
components/ImageGalleryModal.tsx
components/stats/GuessTimelineChart.tsx
hooks/useGalleryNavigation.ts
app/my-albums/page.tsx
app/my-tips/page.tsx
app/admin/page.tsx
lib/utils/exif.ts
app/challenges/[challengeId]/page.tsx
supabase/migrations/20260622000200_align_aw_calculations_with_spec.sql
supabase/migrations/20260731000100_fix_aw_score_scale_and_profile_metrics.sql
package.json
next.config.ts
eslint.config.mjs
docs/DATABASE.md
docs/FILE_STRUCTURE.md
PROJECT_CONTEXT.md
docs/ITERATION_HISTORY.md

Short description:

centrální auth listener už se při každé změně cesty znovu nevytváří

focus a visibility revalidace session jsou deduplikované a změna refresh tokenu nespouští opakované načtení všech badge

profilové detailní stránky používají společný AuthContext místo vlastních listenerů

událost změny zpráv už omylem nenuluje badge nepřečtených zpráv

chybějící AW RPC se po prvním 404 znovu bezdůvodně nevolá a klient použije bezpečný fallback

AW skóre je podle specifikace podepsaná hodnota bez chybného posunu o 100 bodů

staré lokální výpočty AW skóre v kartě postu a detailu bodu grafu nyní používají stejný maximální povolený věkový rozdíl jako databáze

profilové AW metriky používají vážené agregace a backendová pravidla viditelnosti

výchozí `npm run dev` používá Turbopack; Webpack je zachován jako ruční fallback

odstraněny další zbytečné mount/tab efekty a nepoužité pomocné proměnné odhalené celoplošným lint auditem

navigace galerie už při změně úvodního obrázku neprovádí synchronní reset stavu v efektu a nevytváří dodatečný render

Behavior unchanged:

autentizační oprávnění, RLS, význam notifikačních badge, feedová pravidla a struktura obsahu zůstávají beze změny

historické `age_guesses.weight_at_guess` se nepřepisují

Risks / edge cases:

databázová migrace převádí uloženou historii a cíle výzev ze staré škály, proto má být před nasazením vytvořena databázová záloha

migrace zatím není na vzdáleném projektu aplikována, protože lokální Supabase CLI nemá přístup k projektu `khcagyptelikhvfcvfdt`

živá mobilní regrese po restartu narazila na připojení vestavěného prohlížeče; dřívější kontrola veřejných stránek na 320 a 360 px neukázala horizontální přetečení a interní stránky byly zkontrolovány staticky

Validation:

`npx tsc --noEmit` prošlo

`npm run build` prošlo v Next.js 16.1.6 včetně TypeScript kontroly a generování 55 stránek

cílený ESLint audit dotčených souborů: 0 chyb, 9 upozornění na existující `<img>`

Iterace 48 — Nasazení AW oprav a sjednocení historie migrací

Feature / change: bezpečné nasazení AW výpočtů do správného Supabase projektu a vytvoření konzistentní migrační historie

Files affected:

supabase/migrations/*.sql
supabase/migrations/20260622000200_align_aw_calculations_with_spec.sql
supabase/migrations/20260731000100_fix_aw_score_scale_and_profile_metrics.sql
backups/before-aw-migration-20260802.dump
backups/before-aw-migration-20260802-schema.sql
PROJECT_CONTEXT.md
docs/DATABASE.md
docs/FILE_STRUCTURE.md
docs/ITERATION_HISTORY.md

Short description:

vytvořena a pomocí `pg_restore --list` ověřena úplná záloha schématu `public` a jeho dat před migrací

na projekt `khcagyptelikhvfcvfdt` přímo aplikována kanonická AW logika, neměnné váhy tipů, nové agregace a v2 RPC

historie 284 AW snapshotů převedena ze staré škály kolem 100 na podepsanou škálu

převedeny baseline a cíle dvou AW výzev; jejich aplikační ochranný trigger byl vypnut pouze uvnitř migrační transakce a následně obnoven

ověřeny funkce `aw_guess_accuracy`, `get_my_power_score_v2`, `get_my_aw_metrics_v2` a `get_profile_aw_metrics_v2`

ověřen rozsah historického skóre `-11.04166330203721` až `11.03033725698635395567` a aktivní stav všech pěti AW triggerů

všech 46 migračních souborů přejmenováno na jedinečné 14místné verze a vzdálená historie označena podle současné databázové reality

Behavior unchanged:

uživatelská neměnnost aktivních výzev, RLS, autentizace a obsah historických tipů zůstávají zachované

`age_guesses.weight_at_guess` nebylo zpětně přepisováno

Important notes:

projekt je na Free tarifu bez automatických záloh; ruční dump je nutné bezpečně uchovat

původní první pokus o převod výzev skončil před `COMMIT` a PostgreSQL jej celý automaticky vrátil zpět; po cílené opravě migrace proběhl úspěšně

po reconciliaci obsahuje `supabase migration list --db-url ...` u všech 46 položek shodné hodnoty `Local` a `Remote`

Iterace 49 — UX sjednocení, mobilní navigace a oprava profilových metrik

Feature / change: zapracování schválených nálezů z uživatelského testování AgeWinners

Files affected:

components/LeftSidebar.tsx
components/AuthShell.tsx
components/MyStatsSummary.tsx
components/NewPostForm.tsx
components/stats/AwAgeTrajectoryChart.tsx
app/login/page.tsx
app/register/page.tsx
app/onboarding/page.tsx
app/my-posts/page.tsx
app/my-tips/page.tsx
app/messages/page.tsx
app/stats/page.tsx
app/users/[userId]/page.tsx
app/profile/privacy/page.tsx
app/my-albums/page.tsx
app/profile/personal/page.tsx
components/PostCard.tsx
lib/api/images.ts
supabase/migrations/20260802000100_ensure_ai_test_profile_flag.sql

Short description:

mobilní profilové, síťové a statistické podmenu je nahrazeno kompaktním rozbalovacím tlačítkem; desktopové podmenu zůstává zachované

nedokončená sekce Chytré doporučení je skryta z běžné navigace a přímá adresa ji označuje jako připravovanou

souhrn profilu nyní preferuje kanonickou v2 hodnotu AW věku stejně jako náhled profilu pro ostatní

období grafu bez dat zůstávají propojena čárkovanou čarou a přístupný popisek už neprezentuje chybějící hodnotu jako AW 0,0

Moje posty načítají po 12 položkách a Moje tipy vykreslují po 10 skupinách; komentáře a reakce se nenačítají pro dosud nezobrazené skupiny

souhlas se zpracováním fotek je před odesílacím tlačítkem, registrace vysvětluje zpracování údajů a onboarding je rozdělen do dvou srozumitelných kroků

doplněny praktické CTA v prázdných stavech, silnější varování u nevratného odtajnění a opravy českých textů

veřejný profil má dočasný kompatibilní fallback, pokud vzdálené DB ještě chybí `user_profiles.is_ai_test_user`; připravena je idempotentní opravná migrace

Behavior unchanged:

RLS, autentizace, pravidla viditelnosti, výpočetní funkce AW a význam uložených statistik zůstávají beze změny

Risks / edge cases:

opravná migrace nebyla z tohoto běhu nasazena, protože Supabase vrátilo pro přihlášený účet chybu oprávnění 403; musí být jednorázově spuštěna přes existující databázové připojení

Validation:

`npx tsc --noEmit` prošlo před závěrečnou kompatibilní úpravou veřejného profilu; následnou chybu typu fallbacku opravila explicitní bezpečná konverze

`npm run build` prošlo v Next.js 16.1.6 včetně TypeScript kontroly a generování 55 stránek

mobilní veřejná kontrola na 360 × 720 px potvrdila čitelný login bez oříznutí a jednosloupcovou registraci

cílený ESLint audit stále hlásí existující dluh ve starších velkých souborech (`any`, synchronní stav v efektu a `<img>`), ne chybu způsobenou touto iterací

---

Iterace 50 — izolovaná Cloudflare autentizace a přesné D1 schéma

Feature / change: příprava Better Auth nad D1 bez přepnutí stávajícího Supabase přihlášení

Files affected:

`lib/cloudflare/auth.ts`

`app/api/cloudflare-auth/[...all]/route.ts`

`cloudflare/auth.config.mjs`

`cloudflare/d1/auth-schema.generated.sql`

`cloudflare/d1/migrations/0001_aw_schema.generated.sql`

`scripts/cloudflare/build-d1-schema.mjs`

`scripts/cloudflare/export-ai-d1-data.mjs`

`scripts/cloudflare/create-local-auth-env.mjs`

`package.json`

Short description:

Better Auth a jeho generátor jsou připnuté na verzi 1.7.2; přesné vygenerované auth schéma je vložené do hlavního návrhu D1

autentizační tabulky používají explicitní názvy, unikátní identitu `(issuer, account_id)`, potřebné indexy a databázový rate limit

experimentální endpoint je oddělený pod `/api/cloudflare-auth` a bez výslovného lokálního přepínače zůstává uzavřený

lokální tajný klíč je vytvořen v ignorovaném `.dev.vars`, není vypsán do konzole ani uložen do Gitu

Behavior unchanged:

localhost na portu 3000, Supabase Auth, přihlašovací UI, RLS, vzdálená D1 a produkční data zůstávají beze změny

Risks / edge cases:

online prostředí musí dostat vlastní URL, tajný klíč a zapnuté ověřování e-mailu; lokální a online D1/R2 se nesmějí sdílet

vzdálená D1 se nesmí naplnit, dokud nebudou přepsané a otestované serverové náhrady PostgreSQL RLS a funkcí

Validation:

připnutý generátor vytvořil schéma úspěšně a čerstvý místní D1 emulátor přijal 118 příkazů schématu a 62 dávek AI dat

kontrola exportu prošla pro 14 AI účtů a 7 487 řádků bez cizí identity

anonymní relace, syntetická registrace a následné načtení cookie relace prošly nad dočasnou D1

cílený ESLint audit a `npm run build:vinext` prošly; běžný Next build dokončil kompilaci, ale jeho celková typová fáze se na tomto počítači neukončila

---

Iterace 51 — první serverově autorizovaný D1 profil

Feature / change: ověření identity a stavu účtu před přístupem k aplikačním datům v D1

Files affected:

`lib/cloudflare/runtime-auth.ts`

`lib/cloudflare/profile-repository.ts`

`lib/cloudflare/auth.ts`

`app/api/cloudflare-auth/[...all]/route.ts`

`app/api/cloudflare/profile/me/route.ts`

`.dev.vars.example`

`scripts/cloudflare/create-local-auth-env.mjs`

Short description:

identita uživatele se odvozuje pouze ze serverově ověřené cookie relace a dotazy do D1 používají parametrizované ID

veřejná registrace je v experimentu výchozím stavem zakázaná a nová relace vznikne jen účtu s aktivním profilem

první chráněný endpoint vrací přihlášenému uživateli pouze jeho vlastní základní profil

Behavior unchanged:

stávající Supabase přihlášení, localhost na portu 3000, uživatelské rozhraní, vzdálená D1 a produkční data zůstávají beze změny

Risks / edge cases:

všechny další D1 endpointy musejí stejnou serverovou kontrolu používat; samotná kontrola ve frontendové části by nebyla dostatečná

při administrativním pozastavení bude později vhodné také okamžitě smazat existující relace, přestože chráněné aplikační endpointy je už nyní odmítnou

lokální požadavek bez `CF-Connecting-IP` používá společný rate-limit klíč; nasazený Worker tuto důvěryhodnou Cloudflare hlavičku dostává automaticky

Validation:

aktivní přihlášení a vlastní profil vrátily `200`; veřejná registrace vrátila `400` a nevložila žádný řádek

pozastavený účet nedostal novou relaci (`401`) a jeho dřívější relace byla na chráněném profilu odmítnuta (`403`)

syntetický testovací účet byl po kontrole vrácen do aktivního stavu

cílený ESLint audit a úplné `npm run build:vinext` prošly

---

Iterace 52 — bezpečný D1 zápis tipů a čistý přepočet agregátů

Feature / change: první chráněný aplikační zápis v D1 podle oficiální AW specifikace

Files affected:

`lib/cloudflare/guess-repository.ts`

`app/api/cloudflare/guesses/route.ts`

`cloudflare/d1/migrations/0002_aw_guess_invariants.sql`

`scripts/cloudflare/export-ai-d1-data.mjs`

`scripts/cloudflare/verify-ai-d1-export.mjs`

`cloudflare/d1/verify.sql`

`PROJECT_CONTEXT.md`

`docs/DATABASE.md`

`docs/FILE_STRUCTURE.md`

`docs/CLOUDFLARE_MIGRATION.md`

Short description:

tipař se odvozuje jen ze serverově ověřené relace a všechny hodnoty dotazu jsou parametrizované

věk se omezuje na 16–116 a Bayesovská váha tipu se počítá ze stavu profilu před vložením

historická váha, věk, fotografie, tipař a čas tipu jsou v D1 neměnné; běžný uživatel nemůže tipovat stejnou fotografii podruhé

zápis kontroluje aktivní účty, vlastnictví fotografie, blokace, moderaci a současnou viditelnost fotografie, postu i všech alb

profilové a fotografické agregáty se aktualizují databázovými triggery ve stejné operaci

export již nekopíruje odvozené agregáty před zdrojovými tipy; nuluje je a nechá je při importu deterministicky znovu sestavit

Behavior unchanged:

stávající Supabase backend, přihlášení, localhost na portu 3000, UI, vzdálená D1 a R2 objekty zůstávají beze změny

Risks / edge cases:

Cloudflare feed, čtení výsledků, profilové metriky a další PostgreSQL/RLS funkce ještě nejsou přepsané, proto zatím nelze provést cutover

současný PostgreSQL feed helper u album/post viditelnosti neodpovídá pravidlu nejpřísnější vrstvy; D1 implementuje zadání a tato odchylka se musí zahrnout do pozdějšího paritního testu

Validation:

cílený ESLint a oba Node syntax checky prošly

nový AI-only export obsahuje 14 AI účtů a 7 487 řádků bez cizí identity nebo předpočítaného tipového agregátu

zcela nová místní D1 přijala obě migrace a 62 importních dávek s 1 771 tipy

počty po importu: 14 profilů, 188 postů, 883 fotografií a 1 771 tipů

profilové i fotografické agregáty vykázaly nula neshod proti nezávislému přepočtu ze zdrojových tipů

runtime testy ověřily omezení věku, váhu 0,6 u prvního tipu, zákaz duplicity, neměnnost váhy a blokaci přes soukromé album

úplné `npm run build:vinext` prošlo před závěrečnou opravou exportu; změna exportu nezasahuje do webového bundle

---

Iterace 53 — serverový D1 feed

Feature / change: serverově autorizovaný návrh dávkování fotografií bez přepnutí klienta

Files affected:

`lib/cloudflare/feed-repository.ts`

`app/api/cloudflare/feed/route.ts`

`PROJECT_CONTEXT.md`

`docs/FILE_STRUCTURE.md`

`docs/CLOUDFLARE_MIGRATION.md`

Short description:

endpoint přijímá pouze omezený počet bezpečně normalizovaných filtrů a identitu získává ze serverové relace

repository vylučuje vlastní a již tipované fotografie, blokace, neaktivní účty a moderátorsky skrytý obsah

viditelnost fotografie, postu a všech alb se vyhodnocuje jako průnik podle oficiální specifikace

návrh zachovává skóre příspěvku, zvýhodnění málo tipovaných a nových fotografií, náhodnou část a nejvýše dvě fotografie jednoho autora

Behavior unchanged:

endpoint není napojený na stávající feed; localhost na portu 3000 a Supabase zůstávají jedinou aktivní uživatelskou cestou

Risks / edge cases:

náhodná část feedu záměrně neumožňuje porovnat přesná ID řádek po řádku s PostgreSQL; před cutoverem je ještě potřeba společný end-to-end test všech klientských stavů

Validation:

cílený ESLint prošel

úplné `npm run build:vinext` prošlo a zahrnulo trasu `/api/cloudflare/feed`

živý Worker test vrátil anonymnímu požadavku `401` a přihlášenému účtu 10 unikátních kandidátů v poměru 7 doporučených a 3 náhodné, nejvýše dva od autora

uložený tip byl okamžitě vyřazen z další dávky a režimy `exclude`/`only` správně rozdělily dočasně skrytou fotografii

dočasný tip i skrytí byly odstraněny, profilové agregáty syntetického účtu se vrátily na nulu a testovací Worker byl vypnut

---

Iterace 54 — plný časový rozsah grafu AW věku (4. 10. 2026)

Příčina: online endpoint používal i pro roční, desetiletý a celoživotní pohled
jen krátkou historii `aw_user_stats_history`. Uživatel proto ve všech dlouhých
intervalech viděl přibližně věk 42,5–42,8 roku.

Dotčené soubory: `lib/aw/trajectory.ts`, `lib/cloudflare/aw-trajectory-repository.ts`,
`app/api/cloudflare/stats/route.ts`, `lib/api/stats.ts`,
`components/stats/AwAgeTrajectoryChart.tsx`, `scripts/verify-aw-trajectory.mjs`
a projektová dokumentace.

Delší pohledy rekonstruují AW z data pořízení fotografií v pětiletém okně a vah
`weight_at_guess` podle specifikace 9.2–9.4. Roční pohled má týdenní body,
desetiletý měsíční a celoživotní roční od 16 let. Osa zahrnuje i prázdná období;
chybějící AW hodnota zůstává null. Skutečný věk vychází z data narození.

Beze změny: dotaz denní historie pro nefiltrovaných 50 dní, schéma databáze,
uložené hodnoty, přihlášení, rozptylový graf po fotografiích a Supabase cesta.

Okrajové případy: žádné fotografie, nulová váha, přestupné datum, hranice pětiletého
okna, budoucí fotografie, souběh tagů a experimentálních fotografií. Rekonstrukce
využívá současné hodnocení historických fotografií, nikoli stav tipů známý tehdy.

Ověření: regresní skript s nezávislými očekávanými hodnotami, skutečným SQL nad
izolovanou SQLite a vykreslením komponenty pro všechny čtyři intervaly prošel.
Cílený ESLint, vinext build a kontrola Worker bundle prošly. Celoprojektové `tsc`
hlásí chyby mimo tuto opravu (legacy admin API, auth bindingy a generované Next typy).

Stav: celý ověřený build byl 5. 10. 2026 nasazen na veřejný Worker jako verze
`c52c76a1-2b61-41d5-a03b-707a8c4eb7fa`. Předchozí verze pro návrat je
`8efa2677-e2a8-4cb6-93b7-50cd252295c9`.

Produkční ověření po nasazení: veřejné auth stránky, přihlášení, profil, feed a
privátní média prošly. Trajectory API vrací roční osu 5. 10. 2025–5. 10. 2026,
desetiletou osu 5. 10. 2016–5. 10. 2026 a celoživotní osu od věku 16 let.
Anonymní přístup ke statistikám zůstává odmítnutý.

---

Iterace 55 — přirozenější doporučené kroky

Dotčený soubor: `components/HotMessagePanel.tsx`.
Každá karta má jeden akční odkaz přes celou šířku spodního řádku.
Průběžné počty zůstávají samostatně nad odkazem. Texty používají přímé výzvy
„Ohodnoť věk ostatních“, „Tipuj ostatní fotky“ a „Podívej se na svůj vývoj“.
Skloňování používá jednotné číslo pouze pro 1, tvar pro několik pouze pro 2–4;
například 83 se nyní zobrazuje jako „83 tvých fotek“.
Na přání uživatele byl upraven text o 10 tipech a doporučení nahrát více různě
starých fotografií. Výpočty, hranice stability, cílové stránky a výběr karet
zůstávají beze změny. Dlouhé odkazy se mohou zalomit; celá plocha je aktivní
a přístupná z klávesnice. Cílený ESLint prošel.

Nasazeno na `agewinners.cz` a `www.agewinners.cz` ve verzi
`ba584494-f2f7-4033-b6c4-3b6768cbb278`. Build, kontrola bundle a dry-run prošly.
Produkční asset obsahuje nové texty i odkaz přes celou šířku. Produkční smoke
test ověřil přihlášení, profil, feed, privátní média a odmítnutí anonymního feedu.
Návratová verze je `c52c76a1-2b61-41d5-a03b-707a8c4eb7fa`.

---

Iterace 56 — doporučení fotek z chybějících období

Změna: sidebar nabídne nejdelší chybějící období věku a odkaz na celoživotní
graf AW. Pod grafem jsou vypsaná všechna chybějící období, důvod pro doplnění
a odkaz k nahrání. Fotky bez tipů mají samostatné vysvětlení.

Dotčené soubory: `lib/aw/photo-gaps.ts`, `lib/cloudflare/photo-gaps-repository.ts`,
`app/api/cloudflare/stats/route.ts`, `lib/api/hotMessages.ts`,
`components/HotMessagePanel.tsx`, `components/stats/PhotoGapNote.tsx`,
`app/stats/page.tsx`, `scripts/verify-photo-gaps.mjs` a projektová dokumentace.

Souhrn je vlastnický, bez změny databázového schématu. Používá datované fotky
od 16 let a celé ukončené roky věku. Soukromé, experimentální i nehodnocené fotky
se počítají jako přítomné. Přehled nezávisí na filtrech grafu; samotná mezera
v AW křivce není důkaz chybějících fotek. Současný rok věku je vynechán.
Neznámé datum, budoucí a moderované/suspendované snímky nejsou podkladem souhrnu.

Beze změny: výpočty AW, viditelnost, několikadenní odklad výsledků a Supabase cesta.
Při nedostupnosti dat se doporučení nezobrazuje. Legacy Supabase tuto novou kartu nemá.
Ověření: cílený ESLint a testy mezer, 36–39 let, nehodnocených snímků, izolace
vlastníka, moderace, budoucích dat a přestupného narození prošly. Regrese AW grafu prošla.
Produkční vinext build rovněž prošel.
Stav: nasazeno na `agewinners.cz` a `www.agewinners.cz` ve verzi
`7fbe49f3-d92e-4311-a400-514004d858db`.
Produkční ověření: nové API i sidebar vracejí shodný souhrn (`200`), anonymní
přístup je odmítnut (`401`), stránka grafu i nové UI assety jsou dostupné.
Smoke test přihlášení, profilu, feedu a privátních médií prošel.
Návratová verze: `ba584494-f2f7-4033-b6c4-3b6768cbb278`. Bez migrace databáze.

## Úrovně komunity a AgeWinner

Schválená varianta A odznaků, přepočet věku na dnešek, tři úrovně Power Score, samostatný titul, společné odhalení nových postů, potvrzení viditelnosti výsledků a správa pravidel. Viz [pravidla](AGE_LEVELS.md).

## AgeWinner po 120 dnech

Připravená změna 0012 ruší povinné Bank iD a posouvá podmínku stáří účtu na 120 dní. Obě cesty, další hranice i výpočet skóre zůstávají zachované. [Správa sociálních sítí](SOCIAL_NETWORKS.md) není součástí výpočtu.

## Sociální sítě a sdílení

Etapy 1 až 5 zahrnují 120 dní členství, jednotlivá publika šesti odkazů, pozvánky s QR kódem, grafiku A se společným W a opravenou hvězdou, zdroje a kontrolu nezkráceného kódu. Zdroj není podmínkou titulů. Nové migrace 0012 a 0013 čekají na vydání.

## Dokončení tipování v sekci Moje tipy

V Mojich tipech lze dokončit tipování postu. Každá fotka má stav odhalení. Přibyla šipka pro další tipy, kompaktní ovládání účtu s přepínačem motivu, oprava pole Věk a přechod z bílé do zelené u Skrývače.

## Inspirace a kontrola odhalení

Zelená přerušovaná linka u režimu Nejdřív tipuj přechází do plné. Kompaktní výběr pohledů zůstává dostupný na malé šířce. Náhledy i tipované fotky mají zaoblené rohy na skutečném obrázku. Kontrola tří fotek ověřuje shodný termín odhalení po posledním tipu. Demo zůstává pouze pro čtení. Další návrhy popisuje AW_VISUAL_HIERARCHY.md.

## Vizuální hierarchie v AW

Veřejné i vlastní profily, alba, posty, tipy, síť, statistiky, zprávy, upozornění, nastavení a nápověda rozlišují popisky a akce podle AW_VISUAL_HIERARCHY.md. Nová upozornění mají tečku do dalšího načtení seznamu. Přístup k obsahu, výpočty a zápisy do databáze se nemění.

## D1 a rozhraní AW – prosinec 2026

Optimalizace D1 zachovává vizuální změny 82fab1e a Inspiraci 8bb6554. Podrobnosti, měření a omezení viz D1_PERFORMANCE.md.

## Feed a spotřeba D1 – prosinec 2026

Lokální optimalizace výběru a načtení karet proti 7ea96db. Měření a kontrola shody v scripts/cloudflare/benchmark-feed.cjs jsou popsané v D1_PERFORMANCE.md. Bez změny schématu.

## Automatické přepočty AW – prosinec 2026

Globální přepočty AW používají od migrace 0015 společnou kontrolu časové platnosti. Metodika je v D1_PERFORMANCE.md.
