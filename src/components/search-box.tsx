'use client';

import { LoaderCircle, Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';

/** Puts what is typed in the address as ?q=, a moment after the last key. The page does the searching. */
export function SearchBox({ label }: { label: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const go = (text: string) => {
    clearTimeout(timer.current);
    // The address at this moment: a tab may have been chosen meanwhile.
    const next = new URLSearchParams(window.location.search);
    if (text.trim()) next.set('q', text.trim()); else next.delete('q');
    start(() => router.replace(`${path}${next.size ? `?${next}` : ''}`, { scroll: false }));
  };
  return (
    <form role="search" className="relative mb-4" onSubmit={(e) => { e.preventDefault(); go(String(new FormData(e.currentTarget).get('q') ?? '')); }}>
      {pending ? <LoaderCircle className="absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-gray-500" aria-hidden />
        : <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-500" aria-hidden />}
      <input className="input pl-9" type="search" name="q" autoComplete="off" maxLength={100} aria-label={label} placeholder={label} defaultValue={params.get('q') ?? ''}
        onChange={(e) => { const text = e.target.value; clearTimeout(timer.current); timer.current = setTimeout(() => go(text), 350); }} />
    </form>
  );
}
