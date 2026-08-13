/**
 * Plans two five-photo posts for every active AI test profile.
 * Prioritizes underrepresented ages and photo categories without changing data.
 * Related audit: output/audit/ai-photo-expansion-current.json
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const AUDIT_PATH = "output/audit/ai-photo-expansion-current.json";
const OUTPUT_PATH = "output/test-seed/ai-expansion-20260812/plan.json";
const PHOTO_CATEGORIES = [
  "bezna",
  "cela_postava",
  "makeup_stylizace",
  "oblicej",
  "postava_bez_obliceje",
  "spolecenske_saty",
  "sport",
  "v_plavkach",
];

const CATEGORY_DETAILS = {
  bezna: {
    scenes: ["klidné ráno doma", "odpoledne v kavárně", "vaření jednoduchého jídla"],
    directions: ["recovery_energy"],
    tags: ["běžný den", "životní styl"],
  },
  cela_postava: {
    scenes: ["procházka městem", "výlet v přírodě", "čekání před kulturní akcí"],
    directions: ["recovery_energy"],
    tags: ["celá postava", "volný čas"],
  },
  makeup_stylizace: {
    scenes: ["příprava na večerní program", "zkoušení nového účesu", "výraznější osobní styl"],
    directions: ["cosmetics_style"],
    tags: ["styl", "péče o sebe"],
  },
  oblicej: {
    scenes: ["přirozený portrét u okna", "momentka po pracovním dni", "portrét venku v měkkém světle"],
    directions: ["cosmetics_style"],
    tags: ["portrét", "přirozenost"],
  },
  postava_bez_obliceje: {
    scenes: ["pohled zezadu na vyhlídce", "chůze po lesní cestě", "odpočinek na břehu vody"],
    directions: ["recovery_energy"],
    tags: ["příroda", "odpočinek"],
  },
  spolecenske_saty: {
    scenes: ["rodinná oslava", "večer v divadle", "pracovní nebo komunitní setkání"],
    directions: ["cosmetics_style"],
    tags: ["společnost", "oblečení"],
  },
  sport: {
    scenes: ["rekreační jízda na kole", "lehký trénink venku", "výlet svižným tempem"],
    directions: ["sport_movement", "recovery_energy"],
    tags: ["pohyb", "kondice"],
  },
  v_plavkach: {
    scenes: ["odpočinek u jezera", "rekreační plavání v bazénu", "letní den u moře"],
    directions: ["sport_movement", "recovery_energy"],
    tags: ["plavání", "léto"],
  },
};

const PERSONA_FOCUS = {
  "AI Andrea": ["cestování a nový klid", "komunita a pomoc druhým"],
  "AI Dominik": ["mladá léta před nehodou", "první práce, překlady a kultura"],
  "AI Hana": ["život kolem volejbalu", "první práce, kultura a klidnější tempo"],
  "AI Ivona": ["první samostatné roky v Brně", "škola, kamarádi a hledání vlastního rytmu"],
  "AI Klára": ["příroda mimo obvyklé trasy", "komunita a klidné volné dny"],
  "AI Lukáš": ["studentská léta mimo počítač", "město, kultura a přátelé"],
  "AI Marie": ["roky mezi prací a rodinou", "chvíle odpočinku během péče o blízké"],
  "AI Matěj": ["začátky dospělosti", "život mimo práci a bouldering"],
  "AI Monika": ["málo zachycená mladá léta", "změny mezi prací, stylem a pohybem"],
  "AI Petr": ["mládí před pracovním kolotočem", "mezidobí mezi stresem a návratem ke kondici"],
  "AI Radim": ["život před rodinnými povinnostmi", "čas s dětmi i chvíle pro sebe"],
  "AI Simona": ["mladá léta mezi lidmi", "roky před novým začátkem"],
  "AI Tereza": ["dospívání mimo módní témata", "práce, kultura a obyčejné volno"],
  "AI Veronika": ["začátky dospělosti", "rodinný život a péče o vlastní energii"],
};

const PERSONA_PHOTO_OVERRIDES = {
  "AI Andrea": [
    null,
    [
      { scene: "přirozený portrét po dobrovolnickém dni", comment: "po prvním dobrovolnickém dni jsem měla dobrý pocit", tags: ["portrét", "dobrovolnictví"] },
      { scene: "komunitní sbírka oblečení", comment: "při sbírce oblečení pro rodiny v okolí", tags: ["komunita", "pomoc"] },
      { scene: "příprava společného oběda v komunitním centru", comment: "společný oběd jsme tehdy vařili pro celé centrum", tags: ["vaření", "komunita"] },
      { scene: "charitativní plavecký den u venkovního bazénu", comment: "plavecký den, při kterém jsme vybírali na dobrou věc", tags: ["plavání", "charita"] },
      { scene: "příprava na benefiční večer", comment: "před benefičním večerem, který jsme chystali několik týdnů", tags: ["benefice", "styl"] },
    ],
  ],
  "AI Dominik": [
    [
      { scene: "nový účes před koncertem", comment: "před koncertem jsem tehdy zkusil trochu jiný styl", tags: ["účes", "koncert"] },
      { scene: "chůze po lesní cestě s batohem", comment: "víkendová cesta, kdy jsme šli skoro celý den", tags: ["turistika", "příroda"] },
      { scene: "večer v univerzitním literárním klubu", comment: "po prvním čtení v univerzitním klubu", tags: ["literatura", "společnost"] },
      { scene: "letní koupání u přehrady", comment: "u přehrady jsme tehdy trávili skoro každý volný víkend", tags: ["plavání", "léto"] },
      { scene: "cesta na amatérský šachový turnaj", comment: "před jedním z prvních větších šachových turnajů", tags: ["šachy", "cestování"] },
    ],
    [
      { scene: "přirozený portrét po dokončení prvního překladu", comment: "pozdní odpoledne po dokončení prvního většího překladu", tags: ["portrét", "překlad"] },
      { scene: "rekreační cesta na kole", comment: "na kole jsem tehdy nejraději vypínal od práce", tags: ["kolo", "pohyb"] },
      { scene: "poznámky k překladu v malé kavárně", comment: "poznámky k překladu jsem často psal v kavárně", tags: ["překlad", "kavárna"] },
      { scene: "upravený účes a sako před literárním večerem", comment: "před literárním večerem jsem se výjimečně trochu vyparádil", tags: ["styl", "literatura"] },
      { scene: "pohled zezadu z hradní vyhlídky", comment: "výlet na hrad během volného víkendu", tags: ["výlet", "vyhlídka"] },
    ],
  ],
  "AI Hana": [
    [
      { scene: "cesta týmu na turnaj při pohledu zezadu", comment: "cesta na turnaj, kdy jsme vezly víc tašek než míčů", tags: ["volejbal", "cestování"] },
      { scene: "školní taneční večer", comment: "jeden z prvních večerů, kdy jsem sportovní věci nechala doma", tags: ["tanec", "společnost"] },
      { scene: "koupání u jezera po tréninku", comment: "po tréninku jsme rovnou skočily do jezera", tags: ["plavání", "volejbal"] },
      { scene: "nový účes před studentským večírkem", comment: "studentský večírek a můj tehdejší oblíbený účes", tags: ["účes", "studentský život"] },
      { scene: "protažení na venkovním hřišti", comment: "lehké protažení po víkendovém tréninku", tags: ["volejbal", "regenerace"] },
    ],
    [
      { scene: "přirozený portrét v první marketingové práci", comment: "portrét z první práce, kde jsem se učila všechno za pochodu", tags: ["portrét", "marketing"] },
      { scene: "cesta městem na pracovní schůzku", comment: "přes město na jednu z prvních samostatných schůzek", tags: ["město", "práce"] },
      { scene: "čtení pracovních poznámek v kavárně", comment: "v kavárně jsem si často rovnala nápady i úkoly", tags: ["kavárna", "marketing"] },
      { scene: "odpočinek zády k fotoaparátu u řeky", comment: "chvíle u řeky po náročném týdnu", tags: ["odpočinek", "řeka"] },
      { scene: "vernisáž malé městské galerie", comment: "vernisáž, na kterou jsem šla po dlouhém pracovním týdnu", tags: ["galerie", "styl"] },
    ],
  ],
  "AI Ivona": [
    [
      { scene: "příchod na kolej při pohledu zezadu", comment: "první cesta na kolej se všemi věcmi najednou", tags: ["kolej", "Brno"] },
      { scene: "plavání v městském bazénu", comment: "bazén mi po prvních týdnech školy pomohl vypnout", tags: ["plavání", "škola"] },
      { scene: "první univerzitní ples", comment: "můj první univerzitní ples v Brně", tags: ["ples", "škola"] },
      { scene: "přirozený portrét u okna na koleji", comment: "obyčejné ráno u okna na koleji", tags: ["portrét", "kolej"] },
      { scene: "venkovní kruhový trénink", comment: "venkovní trénink s holkami ze školy", tags: ["fitness", "kamarádky"] },
    ],
    [
      { scene: "výraznější styl na studentský festival", comment: "na studentský festival jsem zkusila trochu jiný styl", tags: ["festival", "styl"] },
      { scene: "cesta městem na přednášku", comment: "rychlá cesta přes město na ranní přednášku", tags: ["Brno", "škola"] },
      { scene: "společné učení v kavárně", comment: "příprava na zkoušku byla ve dvou snesitelnější", tags: ["učení", "kavárna"] },
      { scene: "odpočinek zády k fotoaparátu u Brněnské přehrady", comment: "chvíle u přehrady po zkouškovém", tags: ["přehrada", "odpočinek"] },
      { scene: "letní plavání u přehrady", comment: "první volný letní den u přehrady", tags: ["plavání", "léto"] },
    ],
  ],
  "AI Klára": [
    [
      { scene: "příprava na malý hudební festival", comment: "před malým letním festivalem jsem poprvé zkusila výraznější líčení", tags: ["festival", "styl"] },
      { scene: "chůze po lesní cestě při pohledu zezadu", comment: "výlet v Českém ráji, kdy jsme se úmyslně vyhnuli hlavní trase", tags: ["Český ráj", "turistika"] },
      { scene: "koupání v přírodním lomu", comment: "voda v lomu byla studená, ale ten klid za to stál", tags: ["plavání", "příroda"] },
      { scene: "celodenní výlet v kopcích", comment: "jeden z výletů, na kterých jsem si začala opravdu čistit hlavu", tags: ["výlet", "příroda"] },
      { scene: "večer v malém divadle", comment: "do malého divadla jsme tehdy chodili skoro každý měsíc", tags: ["divadlo", "kultura"] },
    ],
    [
      { scene: "přirozený portrét po komunitním setkání", comment: "po prvním sousedském setkání, které jsem pomáhala připravit", tags: ["portrét", "komunita"] },
      { scene: "rekreační cesta na kole podél řeky", comment: "volné odpoledne na kole podél řeky", tags: ["kolo", "odpočinek"] },
      { scene: "příprava společného jídla s přáteli", comment: "společné vaření se u nás postupně stalo malou tradicí", tags: ["vaření", "přátelé"] },
      { scene: "výraznější styl před komunitním koncertem", comment: "před koncertem pro náš sousedský projekt", tags: ["koncert", "styl"] },
      { scene: "pohled zezadu z klidné říční vyhlídky", comment: "krátká zastávka u řeky po dlouhém týdnu", tags: ["řeka", "odpočinek"] },
    ],
  ],
  "AI Lukáš": [
    [
      { scene: "pohled zezadu z vyhlídky při školním výletu", comment: "poslední školní výlet a chvíle nad údolím, kde jsme se zastavili skoro všichni", tags: ["školní výlet", "vyhlídka"] },
      { scene: "maturitní ples v tmavém obleku", comment: "maturitní ples byl jeden z mála večerů, kdy jsem tehdy vytáhl oblek", tags: ["maturitní ples", "společnost"] },
      { scene: "letní koupání u jezera", comment: "první prázdniny po maturitě a odpoledne u jezera", tags: ["plavání", "léto"] },
      { scene: "upravený účes a festivalový styl", comment: "na malý hudební festival jsem tehdy zkusil výraznější účes i oblečení", tags: ["festival", "styl"] },
      { scene: "přirozený portrét doma u okna", comment: "obyčejný portrét z období, kdy jsme trávili hodně času doma", tags: ["portrét", "doma"] },
    ],
    [
      { scene: "čekání před vernisáží studentského designu", comment: "před vernisáží, kde jsme vystavovali první společný projekt", tags: ["design", "vernisáž"] },
      { scene: "rekreační jízda na kole městem", comment: "na kole jsem si po práci nejlépe vyčistil hlavu", tags: ["kolo", "město"] },
      { scene: "poslech nové desky v malé kavárně", comment: "nové desky jsme si pouštěli hned po cestě z obchodu", tags: ["hudba", "kavárna"] },
      { scene: "odpočinek zády k fotoaparátu u řeky", comment: "krátká zastávka u řeky cestou z města", tags: ["řeka", "odpočinek"] },
      { scene: "rodinná svatba v letním obleku", comment: "letní rodinná svatba, kde jsem po dlouhé době viděl skoro všechny", tags: ["svatba", "rodina"] },
    ],
  ],
  "AI Marie": [
    [
      { scene: "úprava vlasů před knihovnickým večerem", comment: "před prvním větším večerem v knihovně jsem si dala záležet i na účesu", tags: ["knihovna", "styl"] },
      { scene: "rodinný výlet lesem při pohledu zezadu", comment: "nedělní výlet, při kterém jsme se cestou zastavili na houby", tags: ["rodina", "les"] },
      { scene: "kulturní večer knihovny", comment: "večer se čtenáři a kolegy, na který jsme se připravovali několik týdnů", tags: ["knihovna", "kultura"] },
      { scene: "rodinná cesta na kole", comment: "na kole jsme tehdy vyráželi hlavně po klidných cestách za městem", tags: ["kolo", "rodina"] },
      { scene: "koupání na městském koupališti", comment: "horké odpoledne na koupališti, kdy jsme na chvíli vypnuli od všech povinností", tags: ["koupaliště", "léto"] },
    ],
    [
      { scene: "přirozený portrét na zahradě", comment: "portrét ze zahrady po rodinném obědě", tags: ["portrét", "zahrada"] },
      { scene: "procházka lázeňským městem", comment: "jeden volný den v lázních, kdy jsem nikam nespěchala", tags: ["lázně", "procházka"] },
      { scene: "čtení v malé kavárně", comment: "chvíle s knihou a kávou před cestou domů", tags: ["čtení", "kavárna"] },
      { scene: "upravený vzhled před divadelním večerem", comment: "před divadlem jsem po dlouhé době zkusila výraznější rtěnku", tags: ["divadlo", "styl"] },
      { scene: "pohled zezadu z říční vyhlídky", comment: "krátká zastávka nad řekou během víkendového výletu", tags: ["řeka", "odpočinek"] },
    ],
  ],
  "AI Matěj": [
    [
      { scene: "pohled zezadu z městské vyhlídky", comment: "po prvních týdnech v Brně jsem si šel vyčistit hlavu nad město", tags: ["Brno", "vyhlídka"] },
      { scene: "nový účes před studentským koncertem", comment: "před studentským koncertem jsem poprvé zkusil jiný účes", tags: ["koncert", "styl"] },
      { scene: "promítání studentských filmů", comment: "na promítání studentských filmů jsem tehdy vytáhl jediné sako", tags: ["film", "společnost"] },
      { scene: "letní koupání u přehrady", comment: "u přehrady jsme po zkouškách zůstali až do večera", tags: ["přehrada", "léto"] },
      { scene: "celodenní výlet s batohem", comment: "první výlet, kdy jsem nechal notebook opravdu doma", tags: ["výlet", "příroda"] },
    ],
    [
      { scene: "přirozený portrét na městské lavičce", comment: "obyčejné odpoledne po práci, bez plánů a bez spěchu", tags: ["portrét", "město"] },
      { scene: "rekreační cesta na kole podél řeky", comment: "na kole mi to myslí lépe než u další obrazovky", tags: ["kolo", "řeka"] },
      { scene: "společné vaření s kamarády", comment: "společné vaření po práci se stalo naším malým rituálem", tags: ["vaření", "přátelé"] },
      { scene: "odpočinek zády k fotoaparátu u vody", comment: "krátká zastávka u vody po náročném týdnu", tags: ["voda", "odpočinek"] },
      { scene: "výraznější večerní styl před koncertem", comment: "před večerním koncertem jsem si konečně oblékl něco jiného než mikinu", tags: ["koncert", "styl"] },
    ],
  ],
};

function slugify(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/gu, "")
    .toLowerCase()
    .replace(/^ai\s+/u, "")
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-|-$/gu, "");
}

function dateAtAge(dateOfBirth, age, index) {
  const anniversary = new Date(`${dateOfBirth}T12:00:00Z`);
  anniversary.setUTCFullYear(anniversary.getUTCFullYear() + age);
  const date = new Date(anniversary);
  date.setUTCDate(date.getUTCDate() + 20 + (index % 5) * 35);
  const today = new Date();
  if (date > today) {
    date.setTime(today.getTime() - (index % 5) * 7 * 86_400_000);
    if (date < anniversary) date.setTime(anniversary.getTime() + (index + 1) * 86_400_000);
  }
  return date.toISOString().slice(0, 10);
}

function chooseAges(user) {
  const counts = user.age_photo_counts ?? {};
  const candidates = [];
  for (let age = user.age_range.min; age <= user.age_range.max; age += 1) {
    candidates.push({ age, count: Number(counts[age] ?? 0) });
  }
  const ranked = candidates.sort((left, right) => left.count - right.count || left.age - right.age);
  return Array.from({ length: 10 }, (_, index) => ranked[index % ranked.length].age)
    .sort((left, right) => left - right);
}

function ageOnDate(dateOfBirth, takenAt) {
  const birth = new Date(`${dateOfBirth}T12:00:00Z`);
  const taken = new Date(`${takenAt}T12:00:00Z`);
  let age = taken.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday =
    taken.getUTCMonth() < birth.getUTCMonth() ||
    (taken.getUTCMonth() === birth.getUTCMonth() && taken.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

function chooseCategories(user) {
  const counts = user.category_counts ?? {};
  const ranked = PHOTO_CATEGORIES
    .map((category) => ({ category, count: Number(counts[category] ?? 0) }))
    .sort((left, right) => left.count - right.count || left.category.localeCompare(right.category, "cs"));
  return Array.from({ length: 10 }, (_, index) => ranked[index % ranked.length].category);
}

const audit = JSON.parse(readFileSync(AUDIT_PATH, "utf8"));
const users = audit.users.map((user) => {
  const slug = slugify(user.display_name);
  const ages = chooseAges(user);
  const categories = chooseCategories(user);
  const focuses = PERSONA_FOCUS[user.display_name];
  if (!focuses) throw new Error(`Chybí tematické zaměření pro ${user.display_name}.`);

  const posts = [0, 1].map((postIndex) => ({
    title: `${Math.min(...ages.slice(postIndex * 5, postIndex * 5 + 5))}–${Math.max(...ages.slice(postIndex * 5, postIndex * 5 + 5))} let: ${focuses[postIndex]}`,
    text: `V albu mi z tohoto období zůstalo málo různých momentů. Vracím sem pár obyčejných vzpomínek, které ukazují i jinou část mého života: ${focuses[postIndex]}.`,
    photos: Array.from({ length: 5 }, (_, photoIndex) => {
      const index = postIndex * 5 + photoIndex;
      const age = ages[index];
      const category = categories[index];
      const details = CATEGORY_DETAILS[category];
      const override = PERSONA_PHOTO_OVERRIDES[user.display_name]?.[postIndex]?.[photoIndex];
      const scene = override?.scene ?? details.scenes[index % details.scenes.length];
      return {
        file: `${slug}-${age}-${postIndex + 1}-${photoIndex + 1}.png`,
        taken_at: dateAtAge(user.date_of_birth, age, index),
        real_age_years: age,
        photo_category: category,
        scene,
        comment: override?.comment ?? `${scene}, na tuhle chvíli si ráda vzpomínám`.replace("ráda", user.display_name === "AI Dominik" || user.display_name === "AI Lukáš" || user.display_name === "AI Matěj" || user.display_name === "AI Petr" || user.display_name === "AI Radim" ? "rád" : "ráda"),
        directions: details.directions,
        tags: override?.tags ?? details.tags,
      };
    }),
  }));

  return {
    user_id: user.user_id,
    display_name: user.display_name,
    slug,
    date_of_birth: user.date_of_birth,
    source_photo_count: user.photo_count,
    source_category_counts: user.category_counts,
    posts,
  };
});

const violations = [];
for (const user of users) {
  if (user.posts.length !== 2) violations.push(`${user.display_name}: počet postů není 2.`);
  for (const post of user.posts) {
    if (post.photos.length !== 5) violations.push(`${user.display_name}: post nemá 5 fotografií.`);
    for (const photo of post.photos) {
      if (!PHOTO_CATEGORIES.includes(photo.photo_category)) violations.push(`${photo.file}: neplatná kategorie.`);
      if (new Date(`${photo.taken_at}T23:59:59Z`) > new Date()) violations.push(`${photo.file}: datum je v budoucnosti.`);
      if (ageOnDate(user.date_of_birth, photo.taken_at) !== photo.real_age_years) {
        violations.push(`${photo.file}: datum neodpovídá věku ${photo.real_age_years}.`);
      }
    }
  }
}

const report = {
  created_at: new Date().toISOString(),
  source_audit: AUDIT_PATH,
  user_count: users.length,
  post_count: users.reduce((sum, user) => sum + user.posts.length, 0),
  photo_count: users.reduce((sum, user) => sum + user.posts.reduce((postSum, post) => postSum + post.photos.length, 0), 0),
  violations,
  users,
};

mkdirSync("output/test-seed/ai-expansion-20260812", { recursive: true });
writeFileSync(OUTPUT_PATH, `${JSON.stringify(report, null, 2)}\n`, "utf8");
console.log(JSON.stringify({ output_path: OUTPUT_PATH, user_count: report.user_count, post_count: report.post_count, photo_count: report.photo_count, violations }, null, 2));
if (violations.length > 0) process.exit(1);
