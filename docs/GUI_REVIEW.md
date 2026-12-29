# Společné rozhraní AgeWinners

## Vizuální pravidla

- Hlavní akce má tmavě zelený podklad #00794d a bílý text. Jasnou zelenou ponechat značce a postupu. Zlato je vyhrazené pro titul AgeWinner.
- Pro běžný text používat #182840, pro metadata #52647a. Ve tmě používat barvy tmavého motivu. Stav musí mít textový popis.
- Karta odděluje samostatný obsah. Uvnitř přednostně používat mezery a oddělovací linky. Neinteraktivní stav nemá vypadat jako tlačítko.
- Desktop zachovává volnou pravou plochu a střed pod menu na širokých monitorech. Na menší šířce respektovat dostupné místo. Hlavička má minimálně 68 px, na telefonu 56 px. Při zvětšení textu smí růst.
- Pořadí ikon je nápověda, nastavení, filtr a obnovení. Vynechat pouze neplatné akce. Dotyková plocha má cílit na 44 px.

## Funkční kontrola před vydáním

1. Na 320, 390, 768, 1024 a 1440 px změřit šířku dokumentu a polohu všech osmi hlaviček. Zkontrolovat i delší česká jména, tmavý režim a zvětšení.
2. Otevřít filtr, změnit výběr a zavřít Escape. Ověřit zachování původní volby a návrat fokusu. Pak použít filtr a ověřit jeho vymazání.
3. Ve Feed zkontrolovat tip přes vstup i posuvník a zrušení filtru. V Inspiraci rozbalit témata a vyhledat článek.
4. V Mojich postech se při prázdném účtu otevře editor. Při sbalení musí přežít rozepsaný text po dobu otevřené stránky. Starší kolekce a jejich soukromí zůstanou dostupné.
5. V Mojich tipech ověřit nedokončený post, odpočet a odhalení. Server rozhoduje o přístupu. Filtr nemění pravidla odhalování a používá stav celého postu před výběrem kategorie fotek.
6. V Mojí síti ověřit přepnutí žádostí, kontaktů, blokovaných a hledání. Ve Zprávách ověřit seznam, otevření a návrat. Komentáře ke stejné fotografii v upozorněních musí jít rozbalit jednotlivě.
7. V Mém vývoji zkontrolovat číselné hodnoty obou grafů proti tabulkám, období, nedostatek dat a přepnutí sekce.
8. V profilu ověřit přístupnost soukromí, texty k sociálním odkazům a zpětnou vazbu po uložení. Ověřit obnovu hesla s délkami 7 a 8 znaků. Skutečné odeslání provádět jen na testovacích účtech.

Změny rozhraní nevyžadují D1 migraci. Pro kontrolu plných seznamů a skutečného odesílání nestačí syntetické odpovědi v prohlížeči.
