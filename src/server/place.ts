import 'server-only';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { dailyReports } from '../db/schema.ts';
import type { Point } from '../lib/geo.ts';

/** A place that has only its coordinates. A name may be in any script. */
const COORDS = /^-?[0-9]+[.][0-9]+, -?[0-9]+[.][0-9]+$/;
const lookupOn = () => process.env.GEOCODER === 'nominatim';

/** A readable place for a location: building, street, area, town and pincode. Falls back to coordinates, so a lookup problem never blocks a report. */
export async function placeName(p: Point): Promise<string> {
  const coords = `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
  if (!lookupOn()) return coords;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1&lat=${p.lat}&lon=${p.lng}`,
      { headers: { 'User-Agent': 'internal-attendance-app/1.0', 'Accept-Language': 'en' }, signal: AbortSignal.timeout(4000), cache: 'no-store' },
    );
    if (!res.ok) return coords;
    const { name, address: a = {} } = (await res.json()) as { name?: string; address?: Record<string, string> };
    const street = [a.house_number, a.road].filter(Boolean).join(' ');
    const names = [
      name || a.amenity || a.building || a.shop || a.office, street, a.suburb ?? a.neighbourhood ?? a.quarter ?? a.village ?? a.hamlet,
      a.city ?? a.town ?? a.municipality ?? a.county, a.state_district, a.postcode,
    ];
    return [...new Set(names.filter(Boolean))].join(', ') || coords;
  } catch {
    return coords;
  }
}

let lookedAt = 0;
/**
 * Reports saved while place names were off have only coordinates. Looks up a few at a time, newest first,
 * one a second as OpenStreetMap asks, so older reports get their names over the next page loads. At most once a minute: some places, like the sea, have no name at all.
 */
export async function fillPlaces(db: Db, max = 2) {
  if (!lookupOn() || Date.now() - lookedAt < 60_000) return;
  lookedAt = Date.now();
  const bare = await db.select({ id: dailyReports.id, lat: dailyReports.lat, lng: dailyReports.lng, place: dailyReports.place }).from(dailyReports)
    .where(sql`${dailyReports.place} ~ ${COORDS.source}`).orderBy(desc(dailyReports.submittedAt)).limit(max);
  for (const [i, r] of bare.entries()) {
    if (i) await new Promise((done) => setTimeout(done, 1100));
    const place = await placeName(r);
    if (!COORDS.test(place)) await db.update(dailyReports).set({ place }).where(and(eq(dailyReports.id, r.id), eq(dailyReports.place, r.place)));
  }
}
