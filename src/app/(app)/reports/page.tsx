import type { Metadata } from 'next';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { AutoForm } from '@/components/auto-form.tsx';
import { DateChips } from '@/components/date-chips.tsx';
import { DailyReportsList } from '@/components/daily-reports-list.tsx';
import { DeleteButton } from '@/components/delete-button.tsx';
import { DataTable } from '@/components/data-table.tsx';
import { DayDetail } from '@/components/day-detail.tsx';
import { OverviewReport } from '@/components/overview-report.tsx';
import { DateRange } from '@/components/date-range.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { Popup } from '@/components/popup.tsx';
import { ReportTabs } from '@/components/report-tabs.tsx';
import { getDb } from '@/db/index.ts';
import { deletesAnything, managesStaff, seesEveryone, seesMoney, seesTeam } from '@/lib/roles.ts';
import { isDay, localTime } from '@/lib/time.ts';
import { listClients } from '@/server/clients.ts';
import { filterQuery, formatRange, MAX_DAYS, readFilter, type Preset } from '@/server/filter.ts';
import { listDepartments } from '@/server/people.ts';
import { mayOpen } from '@/server/reports.ts';
import { requireViewer } from '@/server/session.ts';
import { loadReport, overview, peopleInScope, tablesFor } from '@/server/summary.ts';
import { ClientUpload } from './client-upload.tsx';

export const metadata: Metadata = { title: 'Reports' };

export default async function ReportsPage({ searchParams }: PageProps<'/reports'>) {
  const viewer = await requireViewer();
  if (!seesTeam(viewer.role)) notFound();
  const q = await searchParams;
  const db = await getDb();
  const now = new Date();
  const today = localTime(now).day;
  const f = readFilter(q, today);
  const money = seesMoney(viewer.role);
  if (f.tab === 'expenses' && !money) redirect(`/reports?${filterQuery({ ...f, tab: 'overview' })}`);
  const [data, people, departments, clients] = await Promise.all([
    loadReport(db, viewer, f, now), peopleInScope(db, viewer), listDepartments(db),
    f.tab === 'clients' && managesStaff(viewer.role) ? listClients(db) : null,
  ]);
  const openStaff = z.uuid().safeParse(q.open).data;
  const open = openStaff && isDay(q.day) && await mayOpen(db, viewer, openStaff) ? { staffId: openStaff, day: q.day } : null;
  const query = filterQuery(f);
  const tables = f.tab === 'overview' ? [] : tablesFor(data, f.tab);
  const range = (preset: Preset) => `/reports?${filterQuery(f, { range: preset, ...(preset === 'custom' ? { from: f.from, to: f.to } : {}) })}`;
  return (
    <>
      <PageTitle title="DWMS Reports" note={<Link href={`/overview?from=${today.slice(0, 7)}-01&to=${today}`} className="tap underline">My own page</Link>}>
        <p className="text-right text-sm text-gray-600">{formatRange(f)}{f.cut && <span className="block text-xs text-amber-800">Shortened: at most {MAX_DAYS} days at a time.</span>}</p>
      </PageTitle>
      <DateChips on={f.preset} href={range} />
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <AutoForm key={query} action="/reports" className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
          <input type="hidden" name="tab" value={f.tab} /><input type="hidden" name="range" value={f.preset} />
          {seesEveryone(viewer.role) && <select aria-label="Department" className="input min-w-0 flex-1 sm:w-40 sm:flex-none" name="dept" defaultValue={f.departmentId ?? ''}><option value="">All departments</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
          <select aria-label="Staff" className="input min-w-0 flex-1 sm:w-36 sm:flex-none" name="staff" defaultValue={f.staffId ?? ''}><option value="">All staff</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          {f.preset === 'custom' && <DateRange from={f.from} to={f.to} max={today} />}
        </AutoForm>
        <a className="btn w-full sm:w-auto" href={`/reports/export?${filterQuery(f, { full: '1' })}`}><Download className="size-4" aria-hidden />Download Full Report</a>
      </div>
      <ReportTabs on={f.tab} query={query} money={money} />
      {f.tab === 'overview' ? (
        <OverviewReport data={overview(data)} heads={data.heads} showMoney={money} showIdle={q.idle === '1'}
          idleLink={`/reports?${filterQuery(f, q.idle === '1' ? {} : { idle: '1' })}`} excelLink={`/reports/export?${query}`} pdfLink={`/print?${query}`}
          staffLink={(id) => `/reports/staff/${id}?${filterQuery({ ...f, staffId: undefined, departmentId: undefined })}`} />
      ) : (
        <div className="space-y-6">
          {clients && (
            <div className="card divide-y divide-gray-200 overflow-hidden">
              <ClientUpload />
              <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">All clients ({clients.length})</span></summary><div className="px-3 pb-3">
                {!clients.length && <p className="text-sm text-gray-700">None yet.</p>}
                <ul className="divide-y divide-gray-100 text-sm">{clients.map((c) => (
                  <li key={c.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 wrap-anywhere">{c.name}</span>{deletesAnything(viewer.role) && <DeleteButton kind="client" id={c.id} name={c.name} />}</li>
                ))}</ul></div></details>
            </div>
          )}
          {tables.map((t, i) => (
            <section key={t.name}>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 className="section-title">{t.name} <span className="font-normal text-gray-500">({t.rows.length})</span></h2>
                {i === 0 && <p className="flex gap-2"><a className="chip font-semibold text-black" href={`/reports/export?${query}`}><Download className="size-3.5" aria-hidden />Excel</a><a className="chip font-semibold text-black" href={`/print?${query}`} target="_blank">PDF</a></p>}
              </div>
              {f.tab === 'reports' ? <DailyReportsList data={data} dayLink={(d) => `/reports?${filterQuery(f, { open: d.staffId, day: d.day })}`} />
                : <DataTable table={t} mayDelete={deletesAnything(viewer.role)} dayLink={(d) => `/reports?${filterQuery(f, { open: d.staffId, day: d.day })}`} />}
            </section>
          ))}
        </div>
      )}
      {open && <Popup key={`${open.staffId} ${open.day}`} back={`/reports?${query}`} label="Day detail"><DayDetail viewer={viewer} {...open} /></Popup>}
    </>
  );
}
