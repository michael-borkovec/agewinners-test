/**
 * Internal admin-only life story references for AI profiles.
 * Main responsibilities:
 * - Keep non-DB generation context out of public profile data.
 * - Provide read-only admin context for photo-generation continuity.
 * Related modules:
 * - app/api/admin/users/route.ts
 * - app/admin/page.tsx
 */

export type AdminUserLifeStory = {
  title: string;
  source: string;
  text: string;
};

const STORIES_BY_USER_ID: Record<string, AdminUserLifeStory> = {
  "b92951ae-41d7-48e9-b28b-f0cc98b91c6d": {
    title: "AI Lukáš",
    source: "podklad z chatu",
    text:
      "Lukáš vyrostl v menším městě na Moravě a po střední se přestěhoval do Brna. Dlouho byl spíš nenápadný kluk od počítače: hry, škola, brigády, noční učení a málo pohybu. Ve fotkách si tehdy nebyl moc jistý a styl nijak zvlášť neřešil.\n\nNa vysoké si našel partu lidí, se kterou začal chodit ven, na koncerty a na bouldering. Postupně začal víc vnímat oblečení, účes, vousy i to, jak se cítí po týdnu práce, po sportu nebo po probdělé noci. Pohyb si drží rekreačně, bez potřeby vypadat jako fitness influencer.\n\nDnes pracuje jako junior UX/UI designer v Brně. Má rád technologie, hudbu, festivaly, městská kola, bouldering a focení běžných momentek mobilem. AgeWinners ho baví jako hra a sociální feedback: zajímá ho, kolik mu lidé tipnou a jak rozdílně působí podle světla, stylu, únavy, sportu nebo večera s kamarády. Soukromí pro něj zůstává důležité a nemá rád přehnaně reklamní nebo umělý tón.",
  },
  "6b902ffa-1e53-4cec-a3e1-c0e5b94e70eb": {
    title: "AI Radim",
    source: "podklad z chatu",
    text:
      "Radim se ve čtyřiceti rozvedl a zůstal tátou dvou dětí, které jsou pro něj pořád důležité. Je finančně zajištěný a v práci působí stabilně, ale rozvod ho přinutil znovu řešit vlastní sebevědomí, styl a to, jak působí mimo pracovní prostředí.\n\nV mladších letech byl docela aktivní, chodil na výlety, budoval kariéru, založil rodinu a dlouho měl pocit, že život běží správným směrem. Postupně ho ale víc pohltila práce, služební cesty, rodinný režim a pohodlí doma. Pohyb šel stranou, přibyla únava a kolem osmatřiceti už bylo vidět, že forma není jako dřív.\n\nPo čtyřicítce začal přemýšlet, jestli má ještě šanci zaujmout i mladší ženy, jak na něj působí šediny, kouty ve vlasech, vousy, únava v obličeji nebo průměrná postava. Zvažuje jemné estetické změny, ale hlavně zkouší praktičtější věci: lepší oblečení, pravidelnější pohyb, zdravější jídlo, úpravu vousů a vlasů a civilnější sebejistotu.\n\nRadimův příběh není o radikální proměně, ale o návratu na seznamovací trh, hledání pravé lásky a snaze vypadat a působit tak, aby se sám cítil lépe. Jeho slabinou jsou staré zlozvyky, pracovní tempo a občasná nejistota, jestli už na něm není moc vidět věk.",
  },
  "4ed386f2-f474-4052-b121-486a1f013042": {
    title: "AI Ivona",
    source: "podklad z chatu",
    text:
      "Ivona pochází z vesnice, ale po nástupu na ekonomickou vysokou školu v Brně se rychle začala vzdalovat domácímu prostředí. Domů jezdí spíš výjimečně, protože si užívá studentský život, nové kamarádky, město, školu, brigádu, nakupování, kosmetiku, fitko a večery venku.\n\nChce působit dospěle, samostatně a městsky. Částečně proto pracuje při škole, hlavně mimo semestr, aby zvládala studium. Nemá trvalý vztah a spíš poznává lidi bez velkého závazku, zároveň ji přitahují úspěšní a finančně zajištění muži, často i o několik let starší.\n\nJejí příběh je o touze zapadnout do městského prostředí, působit sebejistě a zbavit se dojmu, že je pořád jen holka z vesnice. Zajímá ji móda, atraktivita, líčení, tělo, společenský život a to, jak ji vnímají lidé ve městě.",
  },
  "7d94a8e5-8864-4613-915d-4bbb43d1c4ff": {
    title: "AI Matěj",
    source: "podklad z chatu",
    text:
      "Matěj reprezentuje mladší městský segment, který AgeWinners nepoužívá kvůli anti-agingu, ale kvůli zvědavosti, hře, sociálnímu feedbacku, stylu a sdílení s kamarády. Vyrostl v menším městě na Moravě a po střední se přestěhoval do Brna. Dlouho byl spíš nenápadný kluk od počítače: hry, škola, brigády, noční učení, málo pohybu a občas nejistota ve fotkách.\n\nNa vysoké si našel partu, začal řešit oblečení, účes, vousy, fitko a bouldering, ale nechce působit jako fitness influencer. Zajímá ho, jak se mění dojem podle světla, únavy, spánku, stravy, sportu, pracovního režimu nebo večera s kamarády. AgeWinners ho baví jako hra: nahraje fotku a čeká, kolik mu ostatní tipnou.",
  },
  "498ad4d4-c3f7-4f7e-a731-136d8cb5ae7a": {
    title: "AI Andrea",
    source: "podklad z chatu",
    text:
      "Andrea v 19 letech otěhotněla. Šlo o nemanželské dítě, bohužel ale potratila a tato ztráta ji psychicky silně poznamenala. Po této životní ráně začala pít alkohol a několik let se propadala do závislosti. Ve 24 letech nastoupila na léčení a kolem 27 let se ze závislosti dokázala dostat.\n\nVe 29 letech potkala životní lásku, která jí dala nový smysl života. Partner byl bohatý podnikatel a Andrea díky vztahu získala finanční nezávislost. V dalších letech cestovala do exotických krajin, žila klidnější a stabilnější život a začala se věnovat nadační práci na podporu léčby osob se závislostí.\n\nJejí příběh je citlivý, ale zároveň silný: z bolesti, závislosti a léčby se postupně dostala k nové stabilitě, cestování, vztahu a pomoci lidem, kteří procházejí podobným obdobím.",
  },
  "bef26aca-f71e-4010-af21-0dcade7c2182": {
    title: "AI Klára",
    source: "podklad z chatu",
    text:
      "Klára se narodila 1. 5. 1990. Je štíhlejší, má dlouhé zrzavé vlasy a je spíše přírodně zaměřený, optimisticky laděný člověk. Má ráda přírodu, koně, turistiku, knihy a zdravou stravu. Je vegetariánka a cvičí jógu.\n\nJejí životní styl je klidný, přirozený a aktivní bez okázalosti. Důležitý je pro ni vztah ke zvířatům, pohyb venku, jednoduché zdravé jídlo, čtení a rovnováha mezi městem a přírodou.",
  },
  "a5b9777a-748c-4dbf-8c94-ea42abff4636": {
    title: "AI Dominik",
    source: "podklad z chatu",
    text:
      "Dominik měl mezi 34 a 59 lety výraznou životní mezeru. Kolem 36 let měl nehodu, po které byl několik měsíců v nemocnici. Nějakou dobu nemohl chodit, používal invalidní vozík, později berle a rehabilitoval.\n\nKolem 39 let už byl relativně zdravý, ale měl omezení pohybu. Kvůli tomu dál přibýval na váze. V tomto období se začal více věnovat četbě a začal pracovat jako překladatel.\n\nVe 43 letech začal sportovat a jíst zdravě. Během následujících pěti let se dostal zpět do formy, získal sportovní postavu a zdravotně byl znovu v pořádku.",
  },
  "ad59d261-8f3d-42a4-80b8-37bce9c329de": {
    title: "AI Monika",
    source: "podklad z chatu",
    text:
      "Monika je nesportovní typ. Když byla mladá, byla relativně štíhlá a měla pěknou postavu, takže necítila potřebu cvičit. Do svých asi 35 let se zaměřovala hlavně na pěkné a vyzývavé oblečení, kosmetiku, výraznější make-up a módní doplňky.\n\nZdravé stravě a sportu moc pozornost nevěnovala, takže po dvacítce začala postupně přibírat. Až kolem 40 let se rozhodla radikálně změnit životní styl. Začala se zaměřovat na zdravou stravu, pravidelně sportovat a držet dietu.\n\nBěhem tří let se výrazně proměnila, zhubla, znovu získala štíhlejší postavu a cítila se mnohem lépe. Moničin příběh stojí na kontrastu mezi mladší okázalostí, obdobím zanedbaného režimu a pozdější silnou proměnou životního stylu.",
  },
  "e0554f1c-b98d-4031-86f3-0965ed1f45e0": {
    title: "AI Petr",
    source: "podklad z chatu",
    text:
      "Petr je muž kolem čtyřicítky, který v mládí sportoval spíš rekreačně a vzhled nijak zvlášť neřešil. Po třicítce se jeho život začal točit hlavně kolem práce, dlouhých dnů u počítače, stresu a nepravidelného režimu. Ve 36 letech už byl výrazně obéznější, ztratil kondici a začal cítit, že mu chybí energie i sebevědomí.\n\nPotom začal svůj režim postupně měnit. V roce 2019, kdy mu bylo 38 let, už měl znovu pěknou sportovní postavu a působil výrazně zdravěji. Kolem 42 let si návrat do formy dál upevňoval pohybem, běháním, lepším jídlem a jednodušším upraveným stylem.\n\nZměna pro něj není o modelovském vzhledu, ale o vitalitě, síle, lepším držení těla a pocitu, že má svůj život znovu víc pod kontrolou.",
  },
  "ac33c111-9bdd-4d4f-b84f-200f41564138": {
    title: "AI Tereza",
    source: "podklad z chatu",
    text:
      "Tereza je městská žena narozená 12. 9. 1993. Pracuje v marketingu a zajímá ji skincare, styl, móda, kavárny, městský život a malé proměny vzhledu. Řeší hlavně otázku, jestli působí svěže, přirozeně a mladistvě v různých situacích.\n\nMá ráda rozdíl mezi no make-up dnem, pracovním outfitem, večerním líčením, civilním víkendem a dovolenou. Je trochu perfekcionistka, ale nechce působit jako influencerka. Důležité je pro ni sebevědomí, dobrý pocit ze sebe, péče o pleť, přirozenost a rovnováha mezi prací, vztahem a časem pro sebe.",
  },
  "24226dfd-eba0-4e33-bf6f-8ded79bbc6aa": {
    title: "AI Hana",
    source: "podklad z chatu",
    text:
      "Hana je žena narozená 18. 11. 1974. V dospívání a rané dospělosti hodně sportovala, hlavně plážový volejbal. Nebyla profesionálka, ale letní tréninky, malé turnaje, městské kurty a parta kolem sportu jí daly přirozené držení těla, energii a vztah k pohybu venku.\n\nJe rozvedená, děti už jsou větší a po čtyřicítce začala znovu hledat prostor pro sebe. Její příběh není o snaze omládnout za každou cenu, ale o návratu k sobě: klidnější tempo, jóga, pilates, chůze, cestování, nový šatník, zdravější rituály a vědomější péče o pleť.\n\nKolem 45 let prošla po rozvodu výraznějším restartem. Začala víc cestovat, chodit na jógu, měnit účes a styl oblékání a postupně získávala jistější, elegantnější výraz. Dnes pro ni pozitivní aging znamená vitalitu, eleganci, přirozené sebevědomí a pocit, že pořád vypadá jako ona sama.",
  },
  "07fb6ce5-59d1-496c-8f53-a91a81d0138e": {
    title: "AI Marie",
    source: "podklad z chatu",
    text:
      "Marie je aktivní žena ve zralém věku. Manžel jí před pár lety zemřel na rakovinu a posledních sedm let před jeho smrtí věnovala hlavně péči o něj. Byl odkázaný na lůžko, takže Marie měla jen minimum prostoru pro sebe, své přátele, zájmy a běžný společenský život.\n\nPo jeho odchodu se pomalu učí znovu žít i pro sebe. Nechce zůstat doma stranou a ráda by na sklonku života dohnala věci, na které dlouho nebyl čas: výlety, kulturu, setkávání, zahradu, procházky, rodinu a nové známé. Zároveň řeší, jestli bude zapadat i mezi lidi o něco mladší, třeba kolem šedesátky.\n\nMarie je důležitá tím, že ukazuje pozitivní aging bez tlaku na mladistvost. Nejde jí o soutěžení s mladými, ale o energii, vlídnost, upravenost, radost ze společnosti a pocit, že do života pořád patří.",
  },
  "62918caa-cf86-4ea0-9516-222606b0ea68": {
    title: "AI Simona",
    source: "podklad z chatu",
    text:
      "Simona je energická, společenská žena ze vsi. Má manžela, tři děti, dům, domácnost a kolem toho i běžný venkovský provoz včetně slepic. Je to typ ženy, která drží rodinu pohromadě, umí se postarat, ráda hostí lidi a v jejím životě je hodně jídla, návštěv, oslav a vína.\n\nJe plnoštíhlejší a má výrazné ženské křivky, které k ní přirozeně patří. Nechce působit křehce ani dokonale štíhle, spíš živě, žensky, sebevědomě a trochu temperamentně. Má ráda dobré jídlo, společnost, zahradu, vaření, rodinu a běžné vesnické radosti.\n\nJejí příběh je důležitý pro uživatele, kteří se nepoznávají ve fitness nebo městských beauty profilech. Simona reprezentuje ženu, která má plnější postavu, hodně energie, silné rodinné zázemí a řeší spíš to, jak působí jako přirozená, atraktivní a živá osobnost než jako člověk na proměnové dietě.",
  },
};

export function getAdminUserLifeStory(userId: string): AdminUserLifeStory | null {
  return STORIES_BY_USER_ID[userId] ?? null;
}
