import { after } from 'next/server';
import { Suspense } from 'react';
import { BackButton } from '@/components/back-button.tsx';
import { Logo } from '@/components/brand.tsx';
import { DayPicker } from '@/components/day-picker.tsx';
import { Heartbeat } from '@/components/heartbeat.tsx';
import { Nav } from '@/components/nav.tsx';
import { ViewAs } from '@/components/view-as.tsx';
import { managesStaff, ROLE_NAME, seesTeam, sendsReports } from '@/lib/roles.ts';
import { addDays, formatDay, localTime } from '@/lib/time.ts';
import { getDb } from '@/db/index.ts';
import { fillPlaces } from '@/server/place.ts';
import { loginOff, requireViewer, viewAsList } from '@/server/session.ts';
import { logoutAction } from '../actions.ts';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await requireViewer();
  // Older reports saved with only coordinates get their place names, a few at a time, after the page is sent.
  after(async () => fillPlaces(await getDb()).catch(() => undefined));
  const today = localTime(new Date()).day;
  const days = [0, -1, -2].map((n) => ({ day: addDays(today, n), name: formatDay(addDays(today, n)) }));
  return (
    <>
      <header className="sticky top-0 z-20 border-b border-gray-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-2.5">
          <BackButton />
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            {/* Smaller on narrow phones, so it stays clear of the date. */}
            <Logo className="size-11 max-[389px]:size-9" />
            <div className="min-w-0">
              <p className="text-xl leading-none font-extrabold tracking-tight whitespace-nowrap max-[389px]:text-base max-[389px]:leading-5">DWMS</p>
              <p className="mt-1 truncate text-xs text-gray-500">Daily Work &amp; Expense Reporting</p>
            </div>
          </div>
          <div className="flex min-w-0 shrink-0 flex-col items-end">
            <Suspense><DayPicker days={days} /></Suspense>
            <div className="flex items-center gap-2 text-xs">
              {loginOff() ? <ViewAs people={await viewAsList()} current={viewer.id} /> : (
                <>
                  <span className="max-w-24 truncate font-semibold sm:max-w-60" title={`${viewer.name}, ${ROLE_NAME[viewer.role]}`}>{viewer.name}</span>
                  <span className="hidden text-gray-500 sm:inline">{ROLE_NAME[viewer.role]}</span>
                  <form action={logoutAction} className="flex"><button className="py-0.5 font-semibold text-red-600 underline">Logout</button></form>
                </>
              )}
            </div>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 pt-5 pb-28">{children}</main>
      <Heartbeat id={viewer.id} />
      <Nav team={seesTeam(viewer.role)} staff={managesStaff(viewer.role)} report={sendsReports(viewer.role)} />
    </>
  );
}
