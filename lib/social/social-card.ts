/** Build AW artwork from fixed badge paths and escaped text. All dimensions use a 384-unit layout. */
import { awLogo, badgePaths, badgeColors, badgeTitles } from "./social-mark";
export const formats = {
  "4:5": [1080, 1350],
  "9:16": [1080, 1920],
  "1,91:1": [1200, 628],
} as const;
export type Artwork = {
  tier: number;
  heading: string;
  value: string;
  lines: string[];
  name?: string;
  badge?: boolean;
};
const escapeText = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
export function shareSvg(card: Artwork, format: keyof typeof formats) {
  const [width, height] = formats[format],
    wide = width > height,
    story = height > 1600,
    h = wide ? 326 : story ? 682.667 : 480,
    w = wide ? (326 * 1200) / 628 : 384;
  const i = card.tier,
    accent = badgeColors[i],
    ink = i === 3 ? "#dca524" : accent;
  const text = (
    x: number,
    y: number,
    s: string,
    size: number,
    c = "#19273b",
    weight = 600,
  ) =>
    '<text x="' +
    x +
    '" y="' +
    y +
    '" font-size="' +
    size +
    '" fill="' +
    c +
    '" font-family="Segoe UI, Arial, sans-serif" font-weight="' +
    weight +
    '">' +
    escapeText(s) +
    "</text>";
  const logo =
    '<g transform="translate(28 ' +
    (story ? 76 : 24) +
    ')">' +
    awLogo +
    text(73, 27, "Age", 23, "#1d293d", 700) +
    text(116, 27, "Winners", 23, "#169538", 700) +
    "</g>";
  const mark =
    '<path d="' +
    badgePaths[0] +
    '" fill="none" stroke="#1d293d" stroke-width="5.1" stroke-linecap="round"/><path d="' +
    badgePaths[1] +
    '" fill="' +
    ink +
    '"/>' +
    (i === 2
      ? '<path d="' +
        badgePaths[2] +
        '" stroke="' +
        ink +
        '" fill="none" stroke-width="4"/>'
      : i === 3
        ? '<path d="' + badgePaths[3] + '" fill="' + ink + '"/>'
        : "");
  const curves = Array.from(
    { length: 7 },
    (_, j) =>
      '<g opacity="' +
      (0.16 + j * 0.016) +
      '" transform="translate(' +
      (wide ? w - 422 : w - 439) +
      " " +
      (h - (wide ? 201 : 219) + j * 7 - (story ? 64 : 0)) +
      ') scale(4.1 3.25)"><path d="' +
      badgePaths[0] +
      '" stroke="#64748b" stroke-width=".44" fill="none"/><path d="' +
      badgePaths[1] +
      '" fill="none" stroke="' +
      ink +
      '" stroke-width=".55"/></g>',
  ).join("");
  const y = wide ? 124 : story ? 239 : 155;
  const block =
    text(28, y - 27, (card.name ?? "").slice(0, 22), 15, "#46586a") +
    text(28, y, card.heading, 19, "#35516a") +
    text(
      26,
      y + 63,
      card.badge ? "Age" + badgeTitles[i] : card.value,
      Math.min(49, 520 / (card.badge ? 11 : card.value.length)),
      accent,
      700,
    ) +
    card.lines
      .map((l, j) =>
        text(
          28,
          y + 101 + j * 24,
          l,
          Math.min(18, 564 / l.length),
          "#243b4c",
          400,
        ),
      )
      .join("");
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    height +
    '" viewBox="0 0 ' +
    w +
    " " +
    h +
    '"><defs><linearGradient id="t" x2=".4" y2="1"><stop stop-color="#fff"/><stop offset="1" stop-color="#e4f8ef"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#t)"/>' +
    curves +
    logo +
    '<g transform="translate(' +
    (wide ? 394 : 207) +
    " " +
    (story ? 47 : 6) +
    ') scale(1.45)">' +
    mark +
    "</g>" +
    block +
    text(28, h - (story ? 64 : 24), "agewinners.cz", 16, "#163c36", 700) +
    "</svg>"
  );
}
