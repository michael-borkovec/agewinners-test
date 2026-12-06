/**
 * File purpose
 * - Keep AW normalized-score calculations and display formatting consistent.
 * Main responsibilities
 * - Calculate the signed normalized score from real age and AW age.
 * - Format the canonical -100..+100 percentage scale for the UI.
 * Related APIs, components, or modules
 * - get_my_aw_metrics_v2
 * - get_profile_aw_metrics_v2
 */

export const AW_MIN_AGE = 16;
export const AW_MAX_AGE = 116;

export function getAwMaxError(realAge: number) {
  return Math.max(realAge - AW_MIN_AGE, AW_MAX_AGE - realAge);
}

export function computeAwScoreNormPct(realAgeRaw: unknown, awAgeRaw: unknown): number | null {
  if (realAgeRaw == null || awAgeRaw == null || realAgeRaw === "" || awAgeRaw === "") return null;
  const realAge = Number(realAgeRaw);
  const awAge = Number(awAgeRaw);
  if (!Number.isFinite(realAge) || !Number.isFinite(awAge)) return null;
  if (realAge < AW_MIN_AGE || realAge > AW_MAX_AGE) return null;

  const maxError = getAwMaxError(realAge);
  if (!Number.isFinite(maxError) || maxError <= 0) return null;
  return ((awAge - realAge) / maxError) * 100;
}

export function formatAwScore(value: number | null | undefined, fallback = "—") {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  if (Math.abs(value) < 0.05) return "0.0 %";
  return `${value > 0 ? "+" : ""}${value.toFixed(1)} %`;
}
