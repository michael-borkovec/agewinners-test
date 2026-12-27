/** Compact destination links in profile and privacy previews. No tracking embeds. */
import {
  networks,
  profileUrl,
  readLinks,
  type Network,
  type SocialLink,
} from "@/lib/social/profiles";
export function NetworkIcon({ id }: { id: Network }) {
  const paths = {
    instagram: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.8" r="0.5" />
      </>
    ),
    facebook: (
      <path
        d="M14 22V13H17L17.6 9.5H14V7.5Q14 5.5 16 5.5H18V2.3Q17 2 15 2Q10 2 10 7V9.5H7V13H10V22"
        fill="currentColor"
        stroke="none"
      />
    ),
    linkedin: (
      <>
        <circle cx="5" cy="5" r="1.25" />
        <path
          strokeWidth="3.3"
          d="M5 10V20M11 10V20M11 14C11 9 19 8 19 14V20"
        />
      </>
    ),
    youtube: (
      <>
        <rect x="2" y="5" width="20" height="14" rx="4" />
        <path d="M10 9L15 12 10 15Z" fill="currentColor" />
      </>
    ),
    tiktok: (
      <path strokeWidth="3" d="M20 8Q15 8 14 3V16A4.5 4.5 0 1 1 10 11.5" />
    ),
    x: <path d="M4 3H8L20 21H16ZM4 21L10 14M14 10L20 3" />,
  };
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-6 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {paths[id]}
    </svg>
  );
}
export function LinkChips({
  links,
  preview,
}: {
  links: SocialLink[];
  preview?: "contacts" | "everyone";
}) {
  const rendered = links.flatMap(({ id, url, audience }) => {
    const href = profileUrl(id, url);
    if (!href || (preview && audience !== "everyone" && audience !== preview))
      return [];
    const label = networks.find(([n]) => n === id)![1];
    return [
      <a
        key={id}
        href={href}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-100 bg-emerald-50 px-3 text-sm font-bold text-emerald-900 hover:bg-emerald-100"
        title={href}
      >
        <NetworkIcon id={id} />
        {label}
      </a>,
    ];
  });
  return rendered.length ? (
    <div className="flex flex-wrap gap-2">{rendered}</div>
  ) : null;
}
export function SocialProfiles({
  profile,
  preview,
}: {
  profile: object;
  preview?: "contacts" | "everyone";
}) {
  return (
    <LinkChips
      links={readLinks(profile as Record<string, unknown>)}
      preview={preview}
    />
  );
}
