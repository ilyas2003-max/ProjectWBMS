'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Tells the server this person has the app open on screen. A hidden tab or a locked phone stops it. */
export function Heartbeat({ id }: { id: string }) {
  useEffect(() => {
    const beat = () => { if (document.visibilityState === 'visible') void fetch('/online', { method: 'POST' }).catch(() => {}); };
    beat();
    const timer = setInterval(beat, 60_000);
    document.addEventListener('visibilitychange', beat);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', beat); };
  }, [id]);
  return null;
}

/** Keeps a page that shows who is online up to date. */
export function RefreshEvery({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') router.refresh(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
