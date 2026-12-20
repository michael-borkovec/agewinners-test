/**
 * Consent-gated GA4 measurement for production AgeWinners pages.
 * Keeps private URLs and user content out of events; used by AnalyticsConsent.
 */
export const GA_ID = "G-7XCKQ1NFMK";
export const CONSENT_KEY = "aw:analytics-consent:v1";
export const CONSENT_EVENT = "aw:analytics-consent-changed";
const MAX_AGE = 180 * 24 * 60 * 60 * 1000;
type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};
let enabled = false;
let initialized = false;
let previousPage = "";

export function isAnalyticsHost() {
  return typeof window !== "undefined" && ["agewinners.cz", "www.agewinners.cz"].includes(window.location.hostname);
}

export function readAnalyticsConsent(): boolean | null {
  try {
    const stored = JSON.parse(localStorage.getItem(CONSENT_KEY) || "null");
    return stored && typeof stored.accepted === "boolean" && Number.isFinite(stored.at)
      && Date.now() >= stored.at && Date.now() - stored.at < MAX_AGE ? stored.accepted : null;
  } catch { return null; }
}

export function safePagePath(path: string) {
  const parts = path.split("/").filter(Boolean);
  const fixed = new Set(["about", "admin", "auth", "challenges", "demo", "forgot-password", "help", "login", "login2", "messages", "my-albums", "my-posts", "my-tips", "network", "notifications", "onboarding", "privacy-terms", "profile", "ref", "register", "reset-password", "settings", "stats", "users"]);
  if (!parts.length) return "/";
  if (!fixed.has(parts[0])) return "/other";
  // Only known static subroutes are retained. Names, slugs and IDs are never sent.
  const subroutes = new Set(["basic", "as-seen", "privacy", "social", "security", "personal", "settings"]);
  return "/" + parts.map((part, index) => index === 0 || (index === 1 && subroutes.has(part)) ? part : ":id").join("/");
}

function tag(...args: unknown[]) {
  (window as AnalyticsWindow).gtag?.(...args);
}

export function setAnalyticsEnabled(accepted: boolean) {
  if (!isAnalyticsHost()) return;
  enabled = accepted;
  (window as unknown as Record<string, unknown>)[`ga-disable-${GA_ID}`] = !accepted;
  if (!accepted) {
    previousPage = "";
    // Disable collection before clearing first-party GA cookies. Reload on user revocation
    // also removes the already loaded Google runtime and its automatic listeners.
    for (const cookie of document.cookie.split(";")) {
      const name = cookie.trim().split("=")[0];
      if (!/^_ga(?:_|$)|^_gid$|^_gat/.test(name)) continue;
      for (const domain of ["", "; domain=agewinners.cz", "; domain=.agewinners.cz", `; domain=${location.hostname}`]) {
        document.cookie = `${name}=; Max-Age=0; path=/${domain}; SameSite=Lax`;
      }
    }
    return;
  }
  if (initialized) return;
  initialized = true;
  const target = window as AnalyticsWindow;
  target.dataLayer = target.dataLayer || [];
  // Google's queue expects the Arguments object rather than a plain array.
  // eslint-disable-next-line prefer-rest-params
  target.gtag = function () { target.dataLayer!.push(arguments); };
  tag("consent", "default", {
    analytics_storage: "granted", ad_storage: "denied",
    ad_user_data: "denied", ad_personalization: "denied",
  });
  tag("js", new Date());
  tag("config", GA_ID, {
    send_page_view: false,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    cookie_domain: "agewinners.cz",
    cookie_expires: MAX_AGE / 1000,
    page_location: location.origin + safePagePath(location.pathname),
    page_referrer: safeReferrer(),
    page_title: "AgeWinners",
    ...campaignParameters(),
  });
  const script = document.createElement("script");
  script.id = "aw-google-analytics";
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_ID}`;
  document.head.appendChild(script);
}

function campaignParameters() {
  const query = new URLSearchParams(location.search);
  const parameters: Record<string, string> = {};
  for (const [source, target] of [["utm_source", "campaign_source"], ["utm_medium", "campaign_medium"], ["utm_campaign", "campaign_name"]]) {
    const value = query.get(source);
    // Campaign labels are public metadata. Never use personal data in UTM tags.
    if (value && /^[a-zA-Z0-9_-]{1,80}$/.test(value)) parameters[target] = value;
  }
  return parameters;
}

function safeReferrer() {
  try { return new URL(document.referrer).origin + "/"; } catch { return ""; }
}

export function trackPage(path: string) {
  if (!enabled || !isAnalyticsHost() || readAnalyticsConsent() !== true) return;
  const page = location.origin + safePagePath(path);
  const referrer = previousPage || safeReferrer();
  tag("set", { page_location: page, page_referrer: referrer, page_title: "AgeWinners" });
  tag("event", "page_view", { page_location: page, page_referrer: referrer, page_title: "AgeWinners" });
  previousPage = page;
}

export function trackAnalyticsEvent(event: "registration_start" | "sign_up" | "age_guess" | "photo_upload" | "scroll_90") {
  if (!enabled || !isAnalyticsHost() || readAnalyticsConsent() !== true) return;
  tag("event", event, { send_to: GA_ID });
}
