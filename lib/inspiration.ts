/** Shared Inspiration topics, article schema and disclosure rules. */
export const topics = [
  "Moje cesta",
  "Sport a pohyb",
  "Jídlo a výživa",
  "Wellbeing",
  "Krása a péče",
  "Styl a móda",
  "Psychika a sebevědomí",
  "Vztahy a život",
  "Vzpomínky",
  "Zážitky a cestování",
  "Osobní výzvy",
];
export const scopes = {
  draft: "Koncept",
  private: "Jen já",
  contacts: "Moje síť",
  members: "Členové AW",
  public: "Veřejně na internetu",
};
export const modes = {
  read: "Celý článek",
  mask: "Článek se Skrývačem",
  gate: "Upoutávka → tipování → článek",
};
export const day = 86400000;
export function masked(body: string) {
  return body.replace(
    /\[\[([\s\S]*?)\]\]/g,
    (_, part: string) => part.split("|")[1]?.trim() || "🔒 ▰▰▰",
  );
}
export function disclosure(
  row: {
    mode: string;
    alias: string;
    submitted: number | null;
    reveal: number | null;
  },
  own: boolean,
  now: number,
) {
  const open =
    own ||
    row.mode === "read" ||
    Boolean(row.submitted && row.reveal && now >= row.reveal);
  const identified =
    open || !row.alias || Boolean(row.submitted && now >= row.submitted + day);
  return { open, identified };
}
export type Article = {
  demoQuiz?: boolean;
  minutes: number;
  locks: number;
  fragments?: { text: string; locked: boolean }[];
  taken: string[];
  id: string;
  title: string;
  intro: string;
  body: string;
  topics: string[];
  scope: keyof typeof scopes;
  mode: keyof typeof modes;
  alias: string;
  timing: string;
  created: number;
  author: string;
  profile: string | null;
  own: boolean;
  open: boolean;
  cover: boolean;
  count: number;
  ages: number[];
  guesses: number[];
  reveal: number | null;
  liked: number;
  saved: number;
  likes: number;
  linked: number | null;
  draftPost?: number | null;
  comments: { name: string; body: string }[];
  reminder: number;
};
export type Result = {
  items: Article[];
  member: boolean;
  more: boolean;
  days: number;
};
export const endpoint = "/api/cloudflare/inspiration";
export async function call<T>(params: string, data?: unknown): Promise<T> {
  const response = await fetch(endpoint + params, {
    cache: "no-store",
    ...(data
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        }
      : {}),
  });
  const result = (await response.json().catch(() => {
    throw Error("Odpověď serveru se nepodařilo načíst. Zkus to prosím znovu.");
  })) as T & { error?: string };
  if (!response.ok) throw Error(result.error || "Akci se nepodařilo dokončit.");
  return result;
}
