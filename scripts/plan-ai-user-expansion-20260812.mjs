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
  "AI Dominik": ["mladá léta před nehodou", "návrat k běžnému životu a kultuře"],
  "AI Hana": ["aktivní roky a cestování", "styl, kultura a klidnější tempo"],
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
