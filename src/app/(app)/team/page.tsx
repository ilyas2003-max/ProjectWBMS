import type { Metadata } from 'next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { AutoForm } from '@/components/auto-form.tsx';
import { Department } from '@/components/department.tsx';
import { ReportTabs } from '@/components/report-tabs.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { SlotGrid } from '@/components/slot-grid.tsx';
import { getDb } from '@/db/index.ts';
import { seesEveryone, seesMoney, seesTeam } from '@/lib/roles.ts';
import { addDays, formatDay, isDay, localTime } from '@/lib/time.ts';
import { departmentHeads, listDepartments } from '@/server/people.ts';
import { loadDays } from '@/server/reports.ts';
import { requireViewer } from '@/server/session.ts';

export const metadata: Metadata = { title: 'Team' };

export default async function TeamPage({ searchParams }: PageProps<'/team'>) {
  const viewer = await requireViewer();
  if (!seesTeam(viewer.role)) notFound();
  const q = await searchParams;
  const now = new Date();
  const today = localTime(now).day;
  const day = isDay(q.day) && q.day <= today ? q.day : today;
  const dept = z.uuid().safeParse(q.dept).data;
  const db = await getDb();
  const [rows, depts, heads] = await Promise.all([
    loadDays(db, viewer, { from: day, to: day, departmentId: dept }, now), listDepartments(db), departmentHeads(db),
  ]);
  const link = (d: string) => `/team?day=${d}${dept ? `&dept=${dept}` : ''}`;
  return (
    <>
      <PageTitle title="DWMS Reports"><p className="text-sm text-gray-600">{formatDay(day)}</p></PageTitle>
      <ReportTabs on="day" money={seesMoney(viewer.role)} />
      <div className="mb-4 flex flex-wrap items-end gap-1.5 sm:gap-2">
        <Link href={link(addDays(day, -1))} aria-label="Previous day" title="Previous day" className="btn-light px-2.5 sm:px-3"><ChevronLeft className="size-4" aria-hidden /></Link>
        <AutoForm action="/team" className="flex min-w-0 flex-1 items-end gap-1.5 sm:flex-none sm:gap-2">
          <input key={day} aria-label="Date" className="input min-w-0 flex-1 px-2 sm:w-40 sm:flex-none" type="date" name="day" defaultValue={day} max={today} />
          <button className="btn-light px-3 sm:px-4">Show</button>
          {dept && <input type="hidden" name="dept" value={dept} />}
        </AutoForm>
        {day < today ? <Link href={link(addDays(day, 1))} aria-label="Next day" title="Next day" className="btn-light px-2.5 sm:px-3"><ChevronRight className="size-4" aria-hidden /></Link>
          : <span aria-hidden className="btn-light px-3 opacity-40"><ChevronRight className="size-4" /></span>}
        {seesEveryone(viewer.role) && (
          <AutoForm action="/team" className="w-full sm:ml-auto sm:w-46"><input type="hidden" name="day" value={day} />
            <select aria-label="Department" className="input" name="dept" defaultValue={dept ?? ''}><option value="">All departments</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></AutoForm>
        )}
      </div>
      {!rows.length && <p className="text-sm text-gray-600">No staff to show for this day.</p>}
      <ul className="card divide-y divide-gray-200 overflow-hidden empty:hidden">
        {rows.map((r) => (
          <li key={r.staff.id}>
            <Link href={`/team/${r.staff.id}?day=${day}`} className="grid gap-2.5 px-3 py-3 hover:bg-gray-50 sm:grid-cols-[1fr_1.4fr] sm:items-center">
              <span className="min-w-0"><span className="block text-sm font-semibold break-words">{r.staff.name}</span><span className="block text-xs text-gray-600"><Department person={r.staff} name={r.staff.department} heads={heads} /></span></span>
              <SlotGrid reports={r.reports} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
