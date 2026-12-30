import Link from 'next/link';
import { PRESETS, type Preset } from '@/server/filter.ts';

/** One row on a wide page. `half` is for a half-width column, where they stay in two rows of three. */
export function DateChips({ on, href, half }: { on: Preset; href: (p: Preset) => string; half?: boolean }) {
  return (
    <nav aria-label="Dates" className={`mb-3 grid grid-cols-3 gap-2 ${half ? '' : 'sm:flex'}`}>
      {(Object.keys(PRESETS) as Preset[]).map((p) => (
        <Link key={p} scroll={false} href={href(p)} aria-current={p === on ? 'true' : undefined}
          className={`rounded-full border px-3 py-1.5 text-center whitespace-nowrap sm:px-3.5 text-xs font-medium ${p === on ? 'border-black bg-black text-white' : 'border-gray-300 hover:border-black'}`}>{PRESETS[p]}</Link>
      ))}
    </nav>
  );
}
