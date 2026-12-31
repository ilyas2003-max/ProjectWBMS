'use client';

import { useLayoutEffect, useRef } from 'react';

/** On a narrow screen a row of tabs scrolls sideways: this keeps the current one in sight. */
export function ShowCurrent({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = ref.current?.firstElementChild as HTMLElement | null;
    const on = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (row && on) row.scrollLeft = Math.max(0, on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2);
  });
  return <div ref={ref}>{children}</div>;
}
