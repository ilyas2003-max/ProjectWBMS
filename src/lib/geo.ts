export type Point = { lat: number; lng: number };

export const USUAL_RADIUS_M = 2000;
export const USUAL_DAYS = 60;
/** How far a location may be off is taken from the distance, up to this much: without GPS a phone or computer can be kilometres wrong. */
const MAX_ERROR_M = 5000;
/** Over 2 km from the usual place, even if the location is as far off as the device says it may be. */
export const isElsewhere = (awayM: number, accuracyM = 0) => awayM - Math.min(accuracyM, MAX_ERROR_M) > USUAL_RADIUS_M;

export function distanceM(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2
    + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Where most of a person's own reports came from: the report with the most others within 2 km.
 * Needs two reports near each other, so new staff have no usual place. Pass newest first: the newest wins a tie.
 */
export function usualPlace<T extends Point>(reports: T[]): T | null {
  let best: T | null = null;
  let most = 1;
  for (const r of reports) {
    const near = reports.filter((o) => distanceM(r, o) <= USUAL_RADIUS_M).length;
    if (near > most) [best, most] = [r, near];
  }
  return best;
}
