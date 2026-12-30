import 'server-only';
import type { Point } from '../lib/geo.ts';

/** A readable place for a location. Falls back to coordinates, so a lookup problem never blocks a report. */
export async function placeName(p: Point): Promise<string> {
  const coords = `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
  if (process.env.GEOCODER !== 'nominatim') return coords;
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&lat=${p.lat}&lon=${p.lng}`,
      { headers: { 'User-Agent': 'internal-attendance-app/1.0', 'Accept-Language': 'en' }, signal: AbortSignal.timeout(4000), cache: 'no-store' },
    );
    if (!res.ok) return coords;
    const a = ((await res.json()) as { address?: Record<string, string> }).address ?? {};
    const names = [a.suburb ?? a.neighbourhood ?? a.village, a.city ?? a.town ?? a.county, a.state_district, a.postcode];
    return [...new Set(names.filter(Boolean))].join(', ') || coords;
  } catch {
    return coords;
  }
}
