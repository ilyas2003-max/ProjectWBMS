'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useTransition } from 'react';

/** The dates of one list, kept in the address as ?name=, name_from and name_to, so each list on a page has its own. Use it through ListDates. */
export function DateSelect({ name, label, options, on, from, to, max }: {
  name: string; label: string; options: [string, string][]; on: string; from: string; to: string; max: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const go = (preset: string, a = from, b = to) => {
    const next = new URLSearchParams(window.location.search);
    for (const k of [name, `${name}_from`, `${name}_to`]) next.delete(k);
    if (preset) next.set(name, preset);
    if (preset === 'custom') { next.set(`${name}_from`, a); next.set(`${name}_to`, b); }
    start(() => router.replace(`${path}${next.size ? `?${next}` : ''}`, { scroll: false }));
  };
  const field = 'input min-w-0 px-2';
  return (
    <div className={`mb-3 ${pending ? 'opacity-60' : ''}`} aria-busy={pending}>
      <label className="flex items-center gap-2"><span className="shrink-0 text-sm text-gray-600">Dates</span>
        <select key={on} aria-label={label} className="input min-w-0 flex-1 sm:max-w-60" defaultValue={on} onChange={(e) => go(e.target.value)}>
          {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select></label>
      {on === 'custom' && (
        <form key={`${from} ${to}`} className="mt-2 grid grid-cols-2 items-end gap-2" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          go('custom', String(f.get('from')), String(f.get('to')));
        }}>
          <label className="min-w-0"><span className="label">From</span><input className={field} type="date" name="from" required defaultValue={from} max={max} /></label>
          <label className="min-w-0"><span className="label">To</span><input className={field} type="date" name="to" required defaultValue={to} max={max} /></label>
          <button className="btn-light col-span-2" disabled={pending}>Show</button>
        </form>
      )}
    </div>
  );
}
