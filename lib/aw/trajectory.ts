/**
 * Historical AW trajectory reconstructed from dated photos and immutable guess weights.
 * Uses the specification's five-year window; related to the Cloudflare stats repository.
 */
export type HistoricalAwView = "1y" | "10y" | "life";
export type HistoricalAwImage = {
  taken_at: string;
  aw_age_image: number;
  real_age_years?: number;
  image_weight: number;
};

const DAY_MS = 86_400_000;

function dateOnly(date: Date) {
  return date.toISOString().slice(0, 10);
}

function shiftYears(date: Date, years: number) {
  const result = new Date(date);
  result.setUTCFullYear(date.getUTCFullYear() + years);
  // Clamp leap-day anniversaries to the last day of February.
  if (result.getUTCMonth() !== date.getUTCMonth()) result.setUTCDate(0);
  return result;
}

export function historicalAwWindowStart(date: Date) {
  return dateOnly(shiftYears(date, -5));
}

export function historicalAwBounds(view: HistoricalAwView, birthDate: string, now = new Date()) {
  const birth = new Date(`${birthDate.slice(0, 10)}T00:00:00Z`);
  const end = new Date(`${dateOnly(now)}T00:00:00Z`);
  if (!Number.isFinite(birth.getTime()) || birth > end) return null;
  const adult = shiftYears(birth, 16);
  const start = view === "life" ? adult : shiftYears(end, view === "1y" ? -1 : -10);
  return { birth, start: new Date(Math.max(start.getTime(), adult.getTime())), end };
}

export function buildHistoricalAwTrajectory(
  images: HistoricalAwImage[], birthDate: string, view: HistoricalAwView, now = new Date(),
) {
  const bounds = historicalAwBounds(view, birthDate, now);
  if (!bounds || bounds.start > bounds.end) return [];
  const { birth, start, end } = bounds;
  const photos = images
    .filter((image) => Number.isFinite(image.aw_age_image) && image.aw_age_image >= 16
      && image.aw_age_image <= 116 && Number.isFinite(image.image_weight) && image.image_weight > 0
      && Number.isFinite(Date.parse(image.taken_at)))
    .map((image) => {
      const day=image.taken_at.slice(0,10);
      const age=image.real_age_years ?? (Number(day.slice(0,4))-birth.getUTCFullYear()-Number(day.slice(5)<birthDate.slice(5,10)));
      return {...image,day,delta:image.aw_age_image-age};
    })
    .sort((a, b) => a.day.localeCompare(b.day));

  // Sample the entire selected interval, even where no photo contributes a value.
  const points = [new Date(start)];
  let index = 1;
  while (true) {
    let next = view === "1y" ? new Date(start.getTime() + index * 7 * DAY_MS) : shiftYears(start, index);
    if (view === "10y") {
      next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + index, 1));
      const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
      next.setUTCDate(Math.min(start.getUTCDate(), lastDay));
    }
    if (next >= end) break;
    points.push(next);
    index += 1;
  }
  if (end > start) points.push(end);

  let left = 0, right = 0, weight = 0, weightedAge = 0;
  return points.map((date) => {
    const day = dateOnly(date);
    const windowStart = historicalAwWindowStart(date);
    while (right < photos.length && photos[right].day <= day) {
      weight += photos[right].image_weight;
      weightedAge += photos[right].delta * photos[right].image_weight;
      right += 1;
    }
    while (left < right && photos[left].day < windowStart) {
      weight -= photos[left].image_weight;
      weightedAge -= photos[left].delta * photos[left].image_weight;
      left += 1;
    }
    if (left === right) { weight = 0; weightedAge = 0; }
    const age=date.getUTCFullYear()-birth.getUTCFullYear()-Number(day.slice(5)<birthDate.slice(5,10));
    return {
      point_date: day,
      real_age_at_point: age,
      aw_age_at_point: weight > 0 ? age + weightedAge / weight : null,
      images_used: right - left,
    };
  });
}
