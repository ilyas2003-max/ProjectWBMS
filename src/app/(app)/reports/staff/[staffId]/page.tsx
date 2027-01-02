import type { Metadata } from 'next';
import { eq } from 'drizzle-orm';
import { ArrowLeft, Download } from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { DateChips } from '@/components/date-chips.tsx';
import { DateRange } from '@/components/date-range.tsx';
import { DeleteButton } from '@/components/delete-button.tsx';
import { Department } from '@/components/department.tsx';
import { BeforeAfter, FileLinks } from '@/components/file-links.tsx';
import { Card } from '@/components/overview-report.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { Place } from '@/components/place.tsx';
import { ReportNote } from '@/components/report-note.tsx';
import { ReportPill } from '@/components/status.tsx';
import { getDb } from '@/db/index.ts';
import { staff } from '@/db/schema.ts';
import { deletesAnything, ROLE_NAME } from '@/lib/roles.ts';
import { SLOT_NAME } from '@/lib/rules.ts';
import { formatDay, formatTime, localTime } from '@/lib/time.ts';
import { ADVANCE_KIND_NAME, ADVANCE_STATUS_NAME, CATEGORY_NAME, EXPENSE_TYPE_NAME, formatMoney, PRIORITY_NAME, TASK_STATUS_NAME } from '@/lib/work.ts';
import { filterQuery, formatRange, MAX_DAYS, readFilter, type Preset } from '@/server/filter.ts';
import { mayOpen } from '@/server/reports.ts';
import { requireViewer } from '@/server/session.ts';
import { tasksOf } from '@/server/tasks.ts';
import { loadReport, overview } from '@/server/summary.ts';

export const metadata: Metadata = { title: 'Staff detail' };

const ATTENDANCE = { full: 'Full day', half: 'Half day', absent: 'Absent' } as const;
const TASK_LOOK = { pending: 'bg-gray-100', in_progress: 'bg-blue-100 text-blue-800', completed: 'bg-green-100 text-green-800', blocked: 'bg-red-100 text-red-800' } as const;
const pill = 'inline-block shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap';

/** Everything one person did in the chosen dates: reports, tasks, expenses, advances and messages, day by day. */
export default async function StaffDetailPage({ params, searchParams }: PageProps<'/reports/staff/[staffId]'>) {
  const viewer = await requireViewer();
  const { staffId } = await params;
  const db = await getDb();
  if (!z.uuid().safeParse(staffId).success || !(await mayOpen(db, viewer, staffId))) notFound();
  const q = await searchParams;
  const now = new Date();
  const today = localTime(now).day;
  const f = { ...readFilter(q, today), staffId, departmentId: undefined };
  const [data, [who]] = await Promise.all([
    loadReport(db, viewer, f, now),
    db.select({ role: staff.role, designation: staff.designation, phone: staff.phone, active: staff.active }).from(staff).where(eq(staff.id, staffId)),
  ]);
  const person = data.people.find((p) => p.id === staffId);
  if (!person || !who) notFound();
  const [t] = overview(data).rows;
  const tasks = tasksOf(person, data.tasks);
  const expenses = data.expenses.filter((e) => e.staffId === staffId);
  const advances = data.advances.filter((a) => a.staffId === staffId);
  const notes = data.notes.filter((n) => n.authorId === staffId);
  const daysOf = data.days.filter((d) => d.staff.id === staffId);
  const dayList = [...new Set([
    ...daysOf.map((d) => d.day), ...tasks.map((x) => x.day), ...expenses.map((e) => e.day), ...advances.map((a) => a.day),
    ...notes.map((n) => localTime(n.at).day),
  ])].sort().reverse();

  const here = (change: Record<string, string>) => `/reports/staff/${staffId}?${filterQuery({ ...f, staffId: undefined }, change)}`;
  const range = (p: Preset) => here({ range: p, ...(p === 'custom' ? { from: f.from, to: f.to } : {}) });
  const back = `/reports?${filterQuery({ ...f, staffId: undefined, tab: 'overview' })}`;
  const all = deletesAnything(viewer.role);
  const money = data.showMoney || viewer.id === staffId;
  const sectionTitle = 'mb-1.5 mt-3 text-[11px] font-semibold tracking-wide text-gray-500 uppercase';

  return (
    <>
      <Link href={back} className="tap mb-3 inline-flex items-center gap-1 text-sm text-gray-600 hover:text-black"><ArrowLeft className="size-4" aria-hidden />All staff</Link>
      <PageTitle title={person.name} note={<>
        {who.designation && `${who.designation} · `}{ROLE_NAME[who.role]} · {person.department ? <Department person={person} name={person.department} heads={data.heads} /> : 'No department'} · {who.phone}
        {!who.active && <b className="text-red-700"> · Switched off</b>}
      </>}>
        <p className="text-right text-sm text-gray-600">{formatRange(f)}{f.cut && <span className="block text-xs text-amber-800">Shortened: at most {MAX_DAYS} days at a time.</span>}</p>
      </PageTitle>
      <DateChips on={f.preset} href={range} />
      {f.preset === 'custom' && (
        <Form key={`${f.from} ${f.to}`} action={`/reports/staff/${staffId}`} scroll={false} className="mb-4">
          <input type="hidden" name="range" value="custom" />
          <DateRange from={f.from} to={f.to} max={today} />
        </Form>
      )}
      <dl className={`mb-4 grid grid-cols-2 gap-3 ${money ? 'sm:grid-cols-4' : ''}`}>
        <Card name="Reports" value={t.onTime + t.late} note={`${t.onTime} on time · ${t.late} late · ${t.missed} missed`} color="text-blue-700" />
        <Card name="Tasks" value={`${t.done} / ${t.tasks}`} note="completed / assigned" color="text-green-700" />
        {money && <Card name="Expense" value={formatMoney(t.spent)} note={t.noBill === 1 ? '1 bill missing' : `${t.noBill} bills missing`} />}
        {money && <Card name="Advance (income)" value={formatMoney(t.advance)} note="approved advances" color="text-green-700" />}
      </dl>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="section-title">Day by day <span className="font-normal text-gray-500">({dayList.length})</span></h2>
        <a className="chip font-semibold text-black" href={`/reports/export?${filterQuery({ ...f, tab: 'overview' }, { full: '1' })}`}><Download className="size-3.5" aria-hidden />Excel</a>
      </div>
      {!dayList.length && <p className="card px-3 py-8 text-center text-sm text-gray-600">Nothing to show for these dates.</p>}
      <div className="space-y-4">
        {dayList.map((day) => {
          const row = daysOf.find((d) => d.day === day);
          const sent = row?.reports.filter((r) => r.submittedAt) ?? [];
          const dayTasks = tasks.filter((x) => x.day === day);
          const dayExpenses = expenses.filter((e) => e.day === day);
          const dayAdvances = advances.filter((a) => a.day === day);
          const dayNotes = notes.filter((n) => localTime(n.at).day === day);
          return (
            <section key={day} className="card p-3.5 sm:p-4" aria-label={formatDay(day)}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold">{formatDay(day)}</h3>
                {row?.attendance && <span className="text-xs text-gray-600">Attendance: <b>{ATTENDANCE[row.attendance.status]}</b>{row.attendance.verifiedBy ? ' · verified' : ''}</span>}
              </div>
              {row && <div className="mt-2 flex flex-wrap gap-1.5">{row.reports.map((r) => (
                <span key={r.slot} className="text-[11px] text-gray-600">{SLOT_NAME[r.slot]} <ReportPill status={r.status} time={r.submittedAt ? formatTime(r.submittedAt) : undefined} /></span>
              ))}</div>}

              {sent.length > 0 && <>
                <h4 className={sectionTitle}>Reports</h4>
                <div className="space-y-2">{sent.map((r) => (
                  <div key={r.slot} className="rounded-xl border border-gray-200 p-2.5 text-sm">
                    <p className="text-xs font-semibold">{SLOT_NAME[r.slot]} · {formatTime(r.submittedAt!)}</p>
                    <p className="mt-1 break-words whitespace-pre-wrap">{r.text}</p>
                    <ReportNote text={r.note} />
                    {r.clients.length > 0 && <p className="mt-1 text-xs text-gray-600">Client: {r.clients.join(', ')}</p>}
                    {r.lat !== null && r.lng !== null && <Place place={r.place} lat={r.lat} lng={r.lng} accuracyM={r.accuracyM} />}
                    <FileLinks files={r.photos} />
                    {all && r.id && <div className="mt-1"><DeleteButton kind="report" id={r.id} name={`the ${SLOT_NAME[r.slot].toLowerCase()} report`} label="Delete report" /></div>}
                    {r.flag && <p className="mt-1.5 rounded-lg bg-red-50 px-2 py-1.5 text-xs text-red-900"><b>Different location · {r.flag.distanceKm} km from usual.</b> Reason: {r.flag.reason}</p>}
                  </div>
                ))}</div>
              </>}

              {dayTasks.length > 0 && <>
                <h4 className={sectionTitle}>Tasks</h4>
                <ul className="space-y-2">{dayTasks.map((x) => (
                  <li key={x.id} className="rounded-xl border border-gray-200 p-2.5 text-sm">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 font-medium wrap-anywhere">{x.title}</span>
                      <span className={`${pill} ${TASK_LOOK[x.status]}`}>{TASK_STATUS_NAME[x.status]}</span>
                    </div>
                    {x.details && <p className="mt-0.5 break-words whitespace-pre-wrap text-xs text-gray-600">{x.details}</p>}
                    <p className="mt-1 text-[11px] text-gray-500">{PRIORITY_NAME[x.priority]} priority · from {x.createdBy} · to {x.target}
                      {x.dueDay && ` · due ${formatDay(x.dueDay)}`}{x.completedDay && ` · completed ${formatDay(x.completedDay)}`}{x.clients.length > 0 && ` · ${x.clients.join(', ')}`}</p>
                    <FileLinks files={[...x.files, ...x.voice]} />
                    {x.notes.length > 0 && <ul className="mt-1.5 space-y-1 border-l-2 border-gray-200 pl-2.5 text-xs">{x.notes.map((n) => (
                      <li key={n.id}><b>{n.author}</b> <span className="text-gray-500">{formatTime(n.at)}</span> <span className="wrap-anywhere whitespace-pre-wrap">{n.text}</span><FileLinks files={n.files} />{all && <> <DeleteButton kind="note" id={n.id} name={n.text} /></>}</li>
                    ))}</ul>}
                    {all && <div className="mt-1"><DeleteButton kind="task" id={x.id} name={x.title} label="Delete task" /></div>}
                  </li>
                ))}</ul>
              </>}

              {dayExpenses.length > 0 && <>
                <h4 className={sectionTitle}>Expenses</h4>
                <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200">{dayExpenses.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-2 text-sm">
                    <span className="min-w-0 flex-1 wrap-anywhere max-sm:basis-full"><span className="block text-[11px] font-semibold text-gray-500">{e.client ? `Client: ${e.client}` : CATEGORY_NAME[e.category]} · {EXPENSE_TYPE_NAME[e.type]}</span><span className="break-words">{e.details}</span></span>
                    <span className="font-semibold tabular-nums max-sm:flex-1">{formatMoney(e.amountPaise)}</span>
                    {e.bill ? <a className="tap text-xs underline" href={`/files/${e.bill.id}`} target="_blank" rel="noreferrer">Bill</a> : <span className="text-xs font-semibold text-red-600">No bill</span>}
                    {all && <DeleteButton kind="expense" id={e.id} name={e.details} />}
                    <BeforeAfter before={e.before} after={e.after} />
                  </li>
                ))}</ul>
              </>}

              {dayAdvances.length > 0 && <>
                <h4 className={sectionTitle}>Advances</h4>
                <ul className="space-y-1 text-sm">{dayAdvances.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3"><span className="min-w-0 break-words">{ADVANCE_KIND_NAME[a.kind]}: {a.reason}
                    <span className="block text-[11px] text-gray-500">{ADVANCE_STATUS_NAME[a.status]}{a.decidedByName ? ` by ${a.decidedByName}` : ''}</span></span>
                    <span className="font-semibold tabular-nums">{formatMoney(a.amountPaise)}{all && <> <DeleteButton kind="advance" id={a.id} name={a.reason} /></>}</span></li>
                ))}</ul>
              </>}

              {dayNotes.length > 0 && <>
                <h4 className={sectionTitle}>Messages on tasks</h4>
                <ul className="space-y-1 text-sm">{dayNotes.map((n, i) => (
                  <li key={i}><span className="text-xs text-gray-500">{formatTime(n.at)} · on “{n.task}”{n.private ? ' · to chosen people' : ''}</span><span className="block break-words whitespace-pre-wrap">{n.text}</span>{all && <DeleteButton kind="note" id={n.id} name={n.text} />}</li>
                ))}</ul>
              </>}

              {!sent.length && !dayTasks.length && !dayExpenses.length && !dayAdvances.length && !dayNotes.length &&
                <p className="mt-2 text-sm text-gray-600">Nothing submitted on this day.</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
