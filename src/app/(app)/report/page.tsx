import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { homeFor, sendsReports } from '@/lib/roles.ts';
import { getDb } from '@/db/index.ts';
import { isClosed, onTimeLimit } from '@/lib/rules.ts';
import { formatDay, formatMinutes, formatTime, localTime } from '@/lib/time.ts';
import { formatMoney } from '@/lib/work.ts';
import { PageTitle } from '@/components/page-title.tsx';
import { listClients } from '@/server/clients.ts';
import { listExpenses } from '@/server/money.ts';
import { getSettings, loadDays } from '@/server/reports.ts';
import { requireViewer } from '@/server/session.ts';
import { listTasks } from '@/server/tasks.ts';
import { SlotForm } from './slot-form.tsx';

export const metadata: Metadata = { title: 'Daily Report' };

export default async function ReportPage() {
  const viewer = await requireViewer();
  if (!sendsReports(viewer.role)) redirect(homeFor(viewer.role));
  const db = await getDb();
  const now = new Date();
  const { day, minutes } = localTime(now);
  const times = await getSettings(db);
  const [[row], clients, tasks, expenses] = await Promise.all([
    loadDays(db, viewer, { from: day, to: day, staffId: viewer.id }, now), listClients(db),
    listTasks(db, viewer, 'mine', now), listExpenses(db, viewer, { from: day, to: day, staffId: viewer.id }),
  ]);
  if (!row) return <p className="text-sm text-gray-600">Daily reports start on {formatDay(times.goLive)}.</p>;
  const completed = tasks.filter((t) => t.status === 'completed').length;
  const totals = [['Tasks completed', completed], ['Tasks pending', tasks.length - completed], ['Total expense', formatMoney(expenses.reduce((n, e) => n + e.amountPaise, 0))]];
  return (
    <>
      <PageTitle title="Daily Report"><p className="text-sm text-gray-600">{formatDay(day)}</p></PageTitle>
      <div className="card divide-y divide-gray-200">
      {row.reports.map((r) => (
        <SlotForm
          key={`${day} ${r.slot}`} slot={r.slot} savedText={r.text} clients={clients} savedClients={r.clientIds} photos={r.photos} place={r.place} spot={r.lat !== null && r.lng !== null ? { lat: r.lat, lng: r.lng } : null} status={r.status}
          sentAt={r.submittedAt && formatTime(r.submittedAt)} limit={formatMinutes(onTimeLimit(r.slot, times))}
          lateUntil={r.slot === 'morning' && minutes >= times.attendanceCutoff ? formatMinutes(times.morningDeadline) : null}
          closedAt={!r.submittedAt && isClosed(r.slot, times, now) ? formatMinutes(times.morningDeadline) : null}
        />
      ))}
      </div>
      <section className="mt-5 grid grid-cols-[1fr_auto] items-center gap-4 rounded-xl bg-gray-100 p-4 sm:grid-cols-[auto_auto_1fr]">
        <div className="min-w-28"><h2 className="section-title leading-tight">Your Report</h2><p className="mt-0.5 text-xs text-gray-600">{formatDay(day)}</p></div>
        <Link href={`/overview?from=${day}&to=${day}`} className="btn">See Your Report</Link>
        <dl className="col-span-2 grid grid-cols-3 divide-x divide-gray-300 sm:col-span-1">
          {totals.map(([label, v]) => (
            <div key={label} className="flex flex-col-reverse justify-end px-2 text-center"><dt className="mt-1 text-[11px] leading-tight text-gray-600">{label}</dt><dd className="text-lg leading-none font-extrabold tabular-nums sm:text-xl">{v}</dd></div>
          ))}
        </dl>
      </section>
    </>
  );
}
