import { MapPin } from 'lucide-react';

/** Where a report was sent from. Opens the exact spot in Google Maps. */
export function Place({ place, lat, lng, className = 'text-gray-600' }: { place: string; lat: number; lng: number; className?: string }) {
  return (
    <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noreferrer" title="Open in Google Maps"
      className={`mt-1.5 flex gap-1.5 text-xs hover:underline ${className}`}>
      <MapPin className="mt-px size-3.5 shrink-0 text-green-700" aria-hidden /><span className="break-words">{place}</span>
    </a>
  );
}
