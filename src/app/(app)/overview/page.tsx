import type { Metadata } from 'next';
import Form from 'next/form';
import { redirect } from 'next/navigation';
import { Department } from '@/components/department.tsx';
import { Card } from '@/components/overview-report.tsx';
import { ClientsCard } from '@/components/clients-card.tsx';
import { DateChips } from '@/components/date-chips.tsx';
import { DateRange } from '@/components/date-range.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { SlotGrid } from '@/components/slot-grid.tsx';
import { getDb } from '@/db/index.ts';
import { seesTeam, sendsReports } from '@/lib/roles.ts';
import { addDays, formatDay, isDay, localTime } from '@/lib/time.ts';
import { formatMoney } from '@/lib/work.ts';
import { formatRange, PRESETS, readFilter, type Preset } from '@/server/filter.ts';
import { requireViewer } from '@/server/session.ts';
import { loadReport, overview } from '@/server/summary.ts';
import { PinForm } from './pin-form.tsx';

export const metadata: Metadata = { title: 'Overview' };

export default async function OverviewPage({ searchParams }: PageProps<'/overview'>) {
  const viewer = await requireViewer();
  const q = await searchParams;
  if (seesTeam(viewer.role) && !q.from && !q.to) redirect('/reports');
  const now = new Date();
  const today = localTime(now).day;
  const to = isDay(q.to) && q.to <= today ? q.to : today;
  const wanted = isDay(q.from) && q.from <= to ? q.from : `${to.slice(0, 7)}-01`;
  const oldest = addDays(to, -365);
  const from = wanted < oldest ? oldest : wanted;
  const db = await getDb();
  const data = await loadReport(db, viewer, { from, to, staffId: viewer.id }, now);
  const { days: rows, tasks, expenses } = data;
  const t = overview(data).totals;
  const me = data.people.find((p) => p.id === viewer.id);
  /** The CEO sends no daily reports, so their page has no report counts or day list. */
  const reports = sendsReports(viewer.role);
  const onDay = (day: string) => {
    const given = tasks.filter((x) => x.day === day);
    const e = expenses.filter((x) => x.day === day);
    return {
      tasks: `${given.filter((x) => x.status === 'completed').length} of ${given.length}`,
      spent: formatMoney(e.reduce((n, x) => n + x.amountPaise, 0)), noBill: e.filter((x) => !x.bill).length,
    };
  };
  const preset = q.custom ? 'custom' : (Object.keys(PRESETS) as Preset[]).find((p) => {
    const f = readFilter({ range: p }, today);
    return p !== 'custom' && f.from === from && f.to === to;
  }) ?? 'custom';
  const link = (p: Preset) => {
    const f = p === 'custom' ? { from, to } : readFilter({ range: p }, today);
    return `/overview?from=${f.from}&to=${f.to}${p === 'custom' ? '&custom=1' : ''}`;
  };
  return (
    <>
      <PageTitle title="My Overview" note={me?.department && <Department person={me} name={me.department} heads={data.heads} />}><p className="text-sm text-gray-600">{formatRange({ from, to })}</p></PageTitle>
      <DateChips on={preset} href={link} />
      {preset === 'custom' && (
        <Form key={`${from} ${to}`} action="/overview" scroll={false} className="mb-4">
          <input type="hidden" name="custom" value="1" />
          <DateRange from={from} to={to} max={today} />
        </Form>
      )}
      <dl className={`mb-6 grid grid-cols-2 gap-3 ${reports ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
        {reports && <Card name="Reports" value={t.onTime + t.late} note={`${t.onTime} on time · ${t.late} late · ${t.missed} missed`} color="text-blue-700" />}
        <Card name="Tasks" value={`${t.done} / ${t.tasks}`} note="completed / assigned" color="text-green-700" />
        <Card name="Expense" value={formatMoney(t.spent)} note={t.noBill === 1 ? '1 bill missing' : `${t.noBill} bills missing`} />
        <Card name="Advance (income)" value={formatMoney(t.advance)} note="approved advances" color="text-green-700" />
      </dl>
      {/* The others have it on the Clients tab of their Overview. */}
      {!seesTeam(viewer.role) && <section className="mb-6"><h2 className="section-title mb-2">Clients</h2><ClientsCard db={db} viewer={viewer} /></section>}
      {reports && <><h2 className="section-title mb-2">Day wise <span className="font-normal text-gray-500">({rows.length})</span></h2>
      {!rows.length && <p className="text-sm text-gray-600">Nothing to show for these dates.</p>}
      <ul className="card grid divide-y divide-gray-200 empty:hidden">
        {rows.map((r) => (
          <li key={r.day} className="p-3">
            <p className="text-sm font-semibold">{formatDay(r.day)}</p>
            <div className="my-2.5"><SlotGrid reports={r.reports} /></div>
            <p className="text-xs text-gray-700">Tasks done {onDay(r.day).tasks} · Expense {onDay(r.day).spent}
              {onDay(r.day).noBill > 0 && <b className="text-red-600"> · {onDay(r.day).noBill} without a bill</b>}</p>
          </li>
        ))}
      </ul></>}
      <PinForm />
    </>
  );
}
