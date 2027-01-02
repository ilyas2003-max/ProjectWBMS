import { MapPin } from 'lucide-react';

/** Where a report was sent from. Opens the exact spot in Google Maps. */
export function Place({ place, lat, lng, accuracyM, className = 'text-gray-600' }: { place: string; lat: number; lng: number; /** How far off it may be, as the device said. */ accuracyM?: number | null; className?: string }) {
  return (
    <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer" title="Open in Google Maps"
      className={`tap mt-1.5 flex gap-1.5 text-xs hover:underline ${className}`}>
      <MapPin className="mt-px size-3.5 shrink-0 text-green-700" aria-hidden /><span className="break-words">{place}{accuracyM && accuracyM > 1000 ? <span className="text-gray-500"> (approximate, within {(accuracyM / 1000).toFixed(1)} km)</span> : null}</span>
    </a>
  );
}
