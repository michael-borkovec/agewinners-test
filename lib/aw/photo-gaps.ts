/**
 * Summarize missing photo years without interpreting gaps in the weighted AW curve.
 * Shared by the owner-only stats endpoint, sidebar recommendations and chart note.
 */
export type PhotoAgeRange = { from: number; to: number };
export type PhotoAgeBucket = { age: number; photos: number; rated: number };
export type PhotoGapSummary = { missing: PhotoAgeRange[]; unrated: PhotoAgeRange[] };

export const PHOTO_GAPS_HREF = "/stats?section=aw-age&view=life&photoGaps=1#aw-age-timeline";

export function photoAgeLabel(range: PhotoAgeRange) {
  return range.from === range.to ? `${range.from} let` : `${range.from}–${range.to} let`;
}

function consecutiveRanges(ages: number[]): PhotoAgeRange[] {
  const ranges: PhotoAgeRange[] = [];
  for (const age of ages) {
    const last = ranges.at(-1);
    if (last && age === last.to + 1) last.to = age;
    else ranges.push({ from: age, to: age });
  }
  return ranges;
}

export function summarizePhotoGaps(buckets: PhotoAgeBucket[], currentAge: number): PhotoGapSummary {
  const empty = { missing: [], unrated: [] };
  if (!Number.isFinite(currentAge) || currentAge < 16 || currentAge > 117) return empty;
  const byAge = new Map<number, { photos: number; rated: number }>();
  for (const bucket of buckets) {
    if (!Number.isInteger(bucket.age) || bucket.age < 16 || bucket.age > 116) continue;
    const previous = byAge.get(bucket.age) ?? { photos: 0, rated: 0 };
    byAge.set(bucket.age, { photos: previous.photos + bucket.photos, rated: previous.rated + bucket.rated });
  }
  const missing: number[] = [], unrated: number[] = [];
  // Do not call the current, still incomplete year of life a historical gap.
  for (let age = 16; age < Math.floor(currentAge); age += 1) {
    const bucket = byAge.get(age);
    if (!bucket || bucket.photos === 0) missing.push(age);
    else if (bucket.rated === 0) unrated.push(age);
  }
  return { missing: consecutiveRanges(missing), unrated: consecutiveRanges(unrated) };
}
