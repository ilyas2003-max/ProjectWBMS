import Link from 'next/link';
import { REPORT_TABS, TAB_NAME, type ReportTab } from '@/server/summary.ts';
import { ShowCurrent } from './show-current.tsx';

/** All of them in sight: on phones over two or three lines, on wider screens in one. */
export function ReportTabs({ on, query = '', money }: { on: ReportTab | 'day'; query?: string; /** May see everyone's expenses. */ money: boolean }) {
  const tabs = [...REPORT_TABS.filter((t) => money || t !== 'expenses').map((t) => {
    const q = new URLSearchParams(query);
    q.set('tab', t);
    return { id: t as string, name: TAB_NAME[t], href: `/reports?${q}` };
  }), { id: 'day', name: 'Day by day', href: '/team' }];
  return (
    <ShowCurrent>
      <nav aria-label="Reports" className="mb-4 flex flex-wrap gap-1 sm:flex-nowrap sm:overflow-x-auto sm:border-b sm:border-gray-200 sm:[scrollbar-width:none]">
        {tabs.map((t) => (
          <Link key={t.id} href={t.href} aria-current={t.id === on ? 'page' : undefined} className={`flex min-h-10 shrink-0 items-center rounded-lg px-2.5 text-sm whitespace-nowrap sm:rounded-none sm:border-b-2 sm:py-2.5 ${t.id === on ? 'bg-gray-200 font-bold sm:border-black sm:bg-transparent' : 'border-transparent font-medium text-gray-600 hover:text-black sm:text-gray-500'}`}>{t.name}</Link>
        ))}
      </nav>
    </ShowCurrent>
  );
}
