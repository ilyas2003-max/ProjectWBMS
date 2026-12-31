import Link from 'next/link';
import { REPORT_TABS, TAB_NAME, type ReportTab } from '@/server/summary.ts';
import { ShowCurrent } from './show-current.tsx';

export function ReportTabs({ on, query = '' }: { on: ReportTab | 'day'; query?: string }) {
  const tabs = [...REPORT_TABS.map((t) => {
    const q = new URLSearchParams(query);
    q.set('tab', t);
    return { id: t as string, name: TAB_NAME[t], href: `/reports?${q}` };
  }), { id: 'day', name: 'Day by day', href: '/team' }];
  return (
    <ShowCurrent>
      <nav aria-label="Reports" className="mb-4 flex gap-1 overflow-x-auto border-b border-gray-200 pr-8 [mask-image:linear-gradient(to_right,black_88%,transparent)] [scrollbar-width:none] sm:pr-0 sm:[mask-image:none]">
        {tabs.map((t) => (
          <Link key={t.id} href={t.href} aria-current={t.id === on ? 'page' : undefined} className={`shrink-0 border-b-2 px-2.5 py-2.5 text-sm whitespace-nowrap ${t.id === on ? 'border-black font-bold' : 'border-transparent font-medium text-gray-500 hover:text-black'}`}>{t.name}</Link>
        ))}
      </nav>
    </ShowCurrent>
  );
}
