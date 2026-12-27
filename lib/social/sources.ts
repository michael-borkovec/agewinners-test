/** Attribution describes the link variant, not the recipient's identity or installed apps. */
export const sources = {
  unknown: "Bez zdroje",
  copy: "Kopírovaný odkaz",
  system: "Nabídka sdílení",
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  x: "X",
  tiktok: "TikTok",
  youtube: "YouTube",
  email: "E-mail",
  qr: "QR kód",
  card: "Karta AW",
} as const;
export type Source = keyof typeof sources;
export type SourceCount = {
  source: Source;
  opens: number;
  registered: number;
  activated: number;
};
export function sourceOf(value: unknown): Source {
  return typeof value === "string" && Object.hasOwn(sources, value)
    ? (value as Source)
    : "unknown";
}
export function slugOf(value: unknown) {
  return typeof value === "string" && /^[a-z]{6,10}$/i.test(value)
    ? value.toLowerCase()
    : "";
}
export function withSource(link: string, source: Source) {
  const url = new URL(link);
  url.searchParams.set("src", source);
  return url.href;
}
export function summarize(
  opens: { source: string; opens: number }[],
  rows: { invite_source?: unknown; activated_at?: unknown }[],
) {
  const totals = new Map<Source, SourceCount>();
  function bucket(input: unknown) {
    const source = sourceOf(input);
    let count = totals.get(source);
    if (!count) {
      count = { source, opens: 0, registered: 0, activated: 0 };
      totals.set(source, count);
    }
    return count;
  }
  for (const stat of opens) bucket(stat.source).opens += stat.opens;
  for (const row of rows) {
    const total = bucket(row.invite_source);
    total.registered++;
    if (row.activated_at) total.activated++;
  }
  return [...totals.values()].sort(
    (a, b) =>
      b.activated - a.activated ||
      b.registered - a.registered ||
      b.opens - a.opens,
  );
}
