import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { addDays, formatDay, localTime } from '@/lib/time.ts';
import { formatMoney } from '@/lib/work.ts';
import type { ReportData } from '@/server/summary.ts';
import { tasksOf } from '@/server/tasks.ts';
import { Department } from './department.tsx';
import { SlotGrid } from './slot-grid.tsx';

/** "Thursday" or "Today · Thursday". */
function dayName(day: string, today: string) {
  const weekday = new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' });
  const near = day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : '';
  return near ? `${near} · ${weekday}` : weekday;
}

/** The Daily Reports tab: one block per date, newest first, with everyone's three reports in it. A row opens that person's day. */
export function DailyReportsList({ data, dayLink }: { data: ReportData; dayLink: (d: { staffId: string; day: string }) => string }) {
  if (!data.days.length) return <p className="card px-3 py-8 text-center text-sm text-gray-600">Nothing to show for this filter.</p>;
  const today = localTime(new Date()).day;
  const days = [...new Set(data.days.map((d) => d.day))].sort().reverse();
  return (
    <div className="space-y-5">
      {days.map((day) => {
        const rows = data.days.filter((d) => d.day === day);
        const reports = rows.flatMap((r) => r.reports);
        const count = (s: string) => reports.filter((r) => r.status === s).length;
        return (
          <section key={day} aria-label={formatDay(day)}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <h3 className="text-sm font-bold">{formatDay(day)} <span className="font-normal text-gray-500">· {dayName(day, today)}</span></h3>
              <p className="text-xs text-gray-600"><b className="font-semibold text-blue-700">{count('on_time')}</b> on time · <b className="font-semibold text-red-600">{count('late')}</b> late · {count('missed')} missed</p>
            </div>
            <ul className="card divide-y divide-gray-200 overflow-hidden">
              {rows.map((r) => {
                const tasks = tasksOf(r.staff, data.tasks.filter((t) => t.day === day));
                const spent = data.expenses.filter((e) => e.staffId === r.staff.id && e.day === day).reduce((n, e) => n + e.amountPaise, 0);
                const away = r.reports.some((x) => x.flag);
                return (
                  <li key={r.staff.id} className={away ? 'bg-red-50/60' : ''}>
                    <Link scroll={false} href={dayLink({ staffId: r.staff.id, day })}
                      className="grid gap-2.5 px-3 py-3 hover:bg-gray-50 sm:grid-cols-[1fr_1.5fr_7rem_1rem] sm:items-center sm:gap-4">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold break-words">{r.staff.name}</span>
                        <span className="block text-xs text-gray-600"><Department person={r.staff} name={r.staff.department} heads={data.heads} />{r.reports.some((x) => x.note) && <b className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-950">Note</b>}</span>
                      </span>
                      <SlotGrid reports={r.reports} />
                      <span className="flex gap-4 text-xs text-gray-600 sm:block sm:space-y-0.5 sm:text-right">
                        <span className="block">Tasks <b className="font-semibold text-black tabular-nums">{tasks.filter((t) => t.status === 'completed').length}/{tasks.length}</b></span>
                        {data.showMoney && <span className="block">Spent <b className="font-semibold text-black tabular-nums">{spent ? formatMoney(spent) : '—'}</b></span>}
                      </span>
                      <ChevronRight className="hidden size-4 text-gray-400 sm:block" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
