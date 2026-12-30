'use client';

import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';

/** canGoBack counts only pages of this site, so Back never leaves the app. Older browsers do not have it. */
const canGoBack = () => (window as { navigation?: { canGoBack: boolean } }).navigation?.canGoBack ?? window.history.length > 1;

/** With nothing to go back to, for example after opening a link, it goes to the person's first page. */
export function BackButton() {
  const router = useRouter();
  return <button type="button" aria-label="Back" title="Back" className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-gray-300 hover:border-black" onClick={() => (canGoBack() ? router.back() : router.push('/'))}><ArrowLeft className="size-5" aria-hidden /></button>;
}
