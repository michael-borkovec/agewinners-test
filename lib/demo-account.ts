/** Shared identity and entry route for the dedicated AgeWinners demo account. */
export const DEMO_EMAIL = "demo@agewinners.cz";
export const DEMO_PATH = "/demo";

export function isDemoEmail(email: string | null | undefined) {
  return email?.trim().toLowerCase() === DEMO_EMAIL;
}

let demoBrowserSession = false;

export function setDemoBrowserSession(value: boolean) {
  demoBrowserSession = value;
}

export function isDemoBrowserSession() {
  return typeof window !== "undefined" && demoBrowserSession;
}
