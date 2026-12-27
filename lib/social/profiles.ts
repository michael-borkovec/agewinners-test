/** Profile destinations and audience rules shared by editor, previews and D1. */
export const networks = [
  ["instagram", "Instagram", "instagram.com", "klara"],
  ["facebook", "Facebook", "facebook.com", "klara.novakova"],
  ["linkedin", "LinkedIn", "linkedin.com", "in/klara-novakova"],
  ["tiktok", "TikTok", "tiktok.com", "@klara"],
  ["youtube", "YouTube", "youtube.com", "@klara"],
  ["x", "X", "x.com", "klara"],
] as const;
export type Network = (typeof networks)[number][0];
export const audiences = {
  private: "Jen já",
  contacts: "Moje spojení",
  everyone: "Všichni v AW",
} as const;
export type Audience = keyof typeof audiences;
export function isAudience(x: unknown): x is Audience {
  return x === "private" || x === "everyone" || x === "contacts";
}
export function isNetwork(x: unknown): x is Network {
  return networks.some(([id]) => id === x);
}
const patterns: Record<Network, RegExp> = {
  instagram: /^[a-z0-9._]{1,30}$/i,
  facebook: /^[a-z0-9.]{1,100}$/i,
  linkedin: /^in\/[\p{L}\p{N}_-]{1,120}$/u,
  tiktok: /^@[\w.]{1,50}$/,
  youtube: /^(?:@[\p{L}\p{N}._-]{1,100}|(?:channel|c|user)\/[\w.-]{1,100})$/u,
  x: /^\w{1,15}$/,
};
export function profileUrl(id: Network, raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 400 || /[\\\s\u0000-\u001f]/u.test(value))
    return null;
  const host = networks.find(([n]) => id === n)![2];
  let path = value;
  if (
    value.includes("/") ||
    value.includes("?") ||
    /^(?:www\.)?(?:instagram|facebook|linkedin|tiktok|youtube|x|twitter)\.com$/i.test(
      value,
    )
  ) {
    try {
      const url = new URL(
        /^https?:\/\//i.test(value) ? value : "https://" + value,
      );
      const domain = url.hostname.replace(/^www\./, "");
      if (
        url.username ||
        url.password ||
        url.port ||
        !(
          domain === host ||
          (id === "x" && domain === "twitter.com") ||
          (id === "facebook" && domain === "m.facebook.com")
        )
      )
        return null;
      path = decodeURIComponent(url.pathname.slice(1).replace(/\/$/, ""));
      if (id === "facebook" && path === "profile.php") {
        const uid = url.searchParams.get("id");
        return uid && /^\d{1,24}$/.test(uid)
          ? "https://facebook.com/profile.php?id=" + uid
          : null;
      }
    } catch {
      return null;
    }
  } else {
    path = value.replace(/^@/, "");
    if (id === "youtube" || id === "tiktok") path = "@" + path;
    if (id === "linkedin") path = "in/" + path;
  }
  if (
    !patterns[id].test(path) ||
    /^(?:\.+|.*\.php|p|reels?|stories|explore|watch|login|groups|events|share|sharer|messages|home|accounts|redirect|intent|settings|search|i|dialog|l|help|privacy|hashtag|oauth|logout)$/i.test(
      path,
    )
  )
    return null;
  return new URL("https://" + host + "/" + path).href;
}
export type SocialLink = { id: Network; url: string; audience: Audience };
export function readLinks(row: Record<string, unknown>): SocialLink[] {
  let map: Record<string, unknown> = {};
  try {
    map = JSON.parse(String(row.social_audiences ?? "{}")) ?? {};
  } catch {
    map = Object.fromEntries(networks.map(([id]) => [id, "private"]));
  }
  return networks.map(([id]) => {
    const url = String(row[id + "_url"] ?? "");
    const a =
      map[id] ??
      (url && !Number(row[id + "_url_hidden"])
        ? row.social_links_visibility
        : "private");
    return { id, url, audience: isAudience(a) ? a : "private" };
  });
}
export function filterSocial(
  row: Record<string, unknown>,
  self: boolean,
  connected: boolean,
  privileged: boolean,
  blocked: boolean,
) {
  for (const { id, url, audience } of readLinks(row)) {
    const visible =
      self ||
      (!blocked &&
        (audience === "everyone" ||
          (audience === "contacts" && (connected || privileged))));
    row[id + "_url"] = visible ? profileUrl(id, url) : null;
    delete row[id + "_url_hidden"];
  }
  if (!self) delete row.social_audiences;
}
