import { after } from 'next/server';
import { Suspense } from 'react';
import { BackButton } from '@/components/back-button.tsx';
import { Logo } from '@/components/brand.tsx';
import { DayPicker } from '@/components/day-picker.tsx';
import { Heartbeat } from '@/components/heartbeat.tsx';
import { Nav } from '@/components/nav.tsx';
import { Notices } from '@/components/notices.tsx';
import { ViewAs } from '@/components/view-as.tsx';
import { managesStaff, ROLE_NAME, seesAccounts, seesTeam, sendsReports } from '@/lib/roles.ts';
import { addDays, formatDay, localTime } from '@/lib/time.ts';
import { getDb } from '@/db/index.ts';
import { fillPlaces } from '@/server/place.ts';
import { loginOff, requireViewer, viewAsList } from '@/server/session.ts';
import { notices } from '@/server/updates.ts';
import { logoutAction } from '../actions.ts';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  // Older reports saved with only coordinates get their place names, a few at a time, after the page is sent.
  after(async () => fillPlaces(await getDb()).catch(() => undefined));
  const news = await notices(await getDb(), viewer, new Date());
  const today = localTime(new Date()).day;
  const days = [0, -1, -2].map((n) => ({ day: addDays(today, n), name: formatDay(addDays(today, n)) }));
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white">
        <div className="relative mx-auto flex max-w-4xl items-center gap-3 px-4 py-2.5">
          <BackButton />
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <Logo className="size-11 max-sm:size-10" />
            <div className={`min-w-0 ${news.updates ? 'max-[419px]:hidden' : ''}`}>
              <p className="text-xl leading-none max-[359px]:text-lg font-extrabold tracking-tight whitespace-nowrap">DWMS</p>
              <p className="mt-1 hidden truncate text-xs text-gray-500 sm:block">Daily Work &amp; Expense Reporting</p>
            </div>
          </div>
          <Notices initial={news} today={today} />
          <div className="flex min-w-0 shrink-0 flex-col items-end">
            <Suspense><DayPicker days={days} /></Suspense>
            <div className="flex items-center gap-2 text-xs">
              {loginOff() ? <ViewAs people={await viewAsList()} current={viewer.id} /> : (
                <>
                  <span className="max-w-32 truncate max-[359px]:max-w-20 font-semibold sm:max-w-60" title={`${viewer.name}, ${ROLE_NAME[viewer.role]}`}>{viewer.name}</span>
                  <span className="hidden text-gray-500 sm:inline">{ROLE_NAME[viewer.role]}</span>
                  <form action={logoutAction} className="flex"><button className="tap py-0.5 font-semibold text-red-600 underline">Logout</button></form>
                </>
              )}
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-5 pb-28">{children}</main>
      <Heartbeat id={viewer.id} />
      <Nav team={seesTeam(viewer.role)} staff={managesStaff(viewer.role)} report={sendsReports(viewer.role)} accounts={seesAccounts(viewer.role)} />
    </>
  );
}
