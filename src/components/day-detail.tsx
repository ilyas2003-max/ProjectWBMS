import { getDb } from '@/db/index.ts';
import { deletesAnything, seesMoney, type Viewer } from '@/lib/roles.ts';
import { onTimeLimit, SLOT_NAME } from '@/lib/rules.ts';
import { formatDay, formatMinutes, formatTime } from '@/lib/time.ts';
import { CATEGORY_NAME, EXPENSE_TYPE_NAME, formatMoney, TASK_STATUS_NAME } from '@/lib/work.ts';
import { departmentHeads } from '@/server/people.ts';
import { getSettings, loadDays } from '@/server/reports.ts';
import { loadPersonDay } from '@/server/summary.ts';
import { DeleteButton } from './delete-button.tsx';
import { Department } from './department.tsx';
import { BeforeAfter, FileLinks } from './file-links.tsx';
import { Place } from './place.tsx';
import { ReportNote } from './report-note.tsx';
import { ReportPill } from './status.tsx';

/** One person's whole day. The page or popup around it has already checked mayOpen. */
export async function DayDetail({ viewer, staffId, day }: { viewer: Viewer; staffId: string; day: string }) {
  const db = await getDb();
  const [[row], times, heads] = await Promise.all([
    loadDays(db, viewer, { from: day, to: day, staffId }, new Date()), getSettings(db), departmentHeads(db),
  ]);
  if (!row) return <p className="mt-4 text-sm text-gray-600">Nothing to show for {formatDay(day)}.</p>;
  const { tasks, expenses } = await loadPersonDay(db, viewer, row.staff, day);
  const all = deletesAnything(viewer.role);
  const money = seesMoney(viewer.role) || viewer.id === staffId;
  return (
    <>
      <h1 className="text-lg leading-tight font-bold">{row.staff.name}</h1>
      {row.staff.department && <p className="text-sm text-gray-600"><Department person={row.staff} name={row.staff.department} heads={heads} /></p>}
      <p className="text-xs text-gray-600">{formatDay(day)}</p>
      <h2 className="small-title">Tasks</h2>
      {!tasks.length && <p className="text-sm text-gray-600">No tasks were given on this day.</p>}
      <ul className="space-y-1.5 text-sm">{tasks.map((t) => (
        <li key={t.id} className="flex justify-between gap-3"><span className={`min-w-0 wrap-anywhere ${t.status === 'completed' ? 'text-gray-500 line-through' : ''}`}>{t.title}</span>
          <span className="shrink-0 text-xs text-gray-600">{TASK_STATUS_NAME[t.status]}{all && <> · <DeleteButton kind="task" id={t.id} name={t.title} /></>}</span></li>
      ))}</ul>
      <h2 className="small-title">Daily reports</h2>
      <div className="space-y-2.5">
        {row.reports.map((r) => (
          <section key={r.slot} className="rounded-xl border border-gray-200 p-3 text-sm">
            <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{SLOT_NAME[r.slot]} Report <span className="block text-xs font-normal text-gray-500">Before {formatMinutes(onTimeLimit(r.slot, times))}</span></h3>
              <ReportPill status={r.status} time={r.submittedAt ? formatTime(r.submittedAt) : undefined} /></div>
            {!r.submittedAt ? <p className="mt-1.5 text-gray-600">Not submitted.</p> : (
              <>
                <p className="mt-1.5 break-words whitespace-pre-wrap">{r.text}</p>
                <ReportNote text={r.note} />
                {r.clients.length > 0 && <p className="mt-1 text-xs text-gray-600">Client: {r.clients.join(', ')}</p>}
                {r.lat !== null && r.lng !== null && <Place place={r.place} lat={r.lat} lng={r.lng} accuracyM={r.accuracyM} />}
                <FileLinks files={r.photos} />
                {all && r.id && <div className="mt-1"><DeleteButton kind="report" id={r.id} name={`the ${SLOT_NAME[r.slot].toLowerCase()} report`} label="Delete report" /></div>}
              </>
            )}
            {r.flag && (
              <div className="mt-2 rounded-xl border border-red-200 bg-red-50 px-2.5 py-2 text-xs text-red-900">
                <p className="font-bold">Different location · {r.flag.distanceKm} km from usual</p>
                <p>Usual: {r.flag.usualPlace}</p><p className="mt-0.5 break-words"><b>Reason:</b> {r.flag.reason}</p>
              </div>
            )}
          </section>
        ))}
      </div>
      {money && <h2 className="small-title">Expenses</h2>}
      {!money ? null : !expenses.length ? <p className="text-sm text-gray-600">No expenses on this day.</p> : (
        <>
          <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200">{expenses.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 wrap-anywhere max-sm:basis-full"><span className="block text-[11px] font-semibold text-gray-500">{e.client ? `Client: ${e.client}` : CATEGORY_NAME[e.category]} · {EXPENSE_TYPE_NAME[e.type]}</span><span className="break-words">{e.details}</span></span>
              <span className="font-semibold tabular-nums max-sm:flex-1">{formatMoney(e.amountPaise)}</span>
              {e.bill ? <a className="tap text-xs underline" href={`/files/${e.bill.id}`} target="_blank" rel="noreferrer">Bill</a> : <span className="text-xs font-semibold text-red-600">No bill</span>}
              {all && <DeleteButton kind="expense" id={e.id} name={e.details} />}
              <BeforeAfter before={e.before} after={e.after} />
            </li>
          ))}</ul>
          <p className="mt-2 text-right text-sm font-bold">Total {formatMoney(expenses.reduce((n, e) => n + e.amountPaise, 0))}</p>
        </>
      )}
    </>
  );
}
