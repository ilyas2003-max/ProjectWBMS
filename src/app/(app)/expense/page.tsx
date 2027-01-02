import type { Metadata } from 'next';
import Form from 'next/form';
import { getDb } from '@/db/index.ts';
import { deletesOwn, seesExpenseOverview } from '@/lib/roles.ts';
import { found, readSearch } from '@/lib/search.ts';
import { addDays, formatDay, localTime } from '@/lib/time.ts';
import { ADVANCE_KIND_NAME, ADVANCE_STATUS_NAME, CATEGORY_NAME, EXPENSE_TYPE_NAME, formatMoney } from '@/lib/work.ts';
import { SearchBox } from '@/components/search-box.tsx';
import { DateChips } from '@/components/date-chips.tsx';
import { DateRange } from '@/components/date-range.tsx';
import { ExpenseDashboard, whoAsked } from '@/components/expense-dashboard.tsx';
import { ListDates } from '@/components/list-dates.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { listClients } from '@/server/clients.ts';
import { filterQuery, formatRange, keepListDates, MAX_DAYS, readFilter, readListDates, type Preset } from '@/server/filter.ts';
import { spending } from '@/server/spending.ts';
import { advancesToDecide, listAdvances, listExpenses, myAdvances } from '@/server/money.ts';
import { requireViewer } from '@/server/session.ts';
import { AdvanceForm, Decide, ExpenseForm, ExpenseItem } from './forms.tsx';

export const metadata: Metadata = { title: 'Expense' };
const LOOK = { pending: 'text-amber-800', approved: 'text-green-800', rejected: 'text-red-700' };

export default async function ExpensePage({ searchParams }: PageProps<'/expense'>) {
  const viewer = await requireViewer();
  const q = await searchParams;
  const search = readSearch(q.q);
  const overview = seesExpenseOverview(viewer.role);
  const db = await getDb();
  const { day } = localTime(new Date());
  const f = { ...readFilter(q, day), tab: 'expenses' as const, staffId: undefined, departmentId: undefined };
  const monthStart = `${day.slice(0, 7)}-01`;
  const dates = readListDates(q, 'mine', day);
  const advanceDates = readListDates(q, 'advances', day);
  const keep = keepListDates(q, ['mine', 'advances']);
  const [month, clients, advances, waiting, dashboard, chosenAdvances] = await Promise.all([
    listExpenses(db, viewer, { from: monthStart, to: day, staffId: viewer.id }), listClients(db),
    myAdvances(db, viewer, addDays(day, -60)), advancesToDecide(db, viewer),
    overview ? Promise.all([listExpenses(db, viewer, f), listAdvances(db, viewer, f)]).then(([e, a]) => spending(e, a, f.from, f.to)) : null,
    advanceDates && listAdvances(db, viewer, { ...advanceDates, staffId: viewer.id }),
  ]);
  const today = month.filter((e) => e.day === day);
  /** The dates alone show your own; a search by the CEO or Admin looks through everyone's. */
  const shown = !search && !dates ? today : (await listExpenses(db, viewer, { ...(dates ?? { from: addDays(day, -365), to: day }), staffId: overview && search ? undefined : viewer.id })).filter((e) => found(search, [
    e.staff, e.details, CATEGORY_NAME[e.category], EXPENSE_TYPE_NAME[e.type], e.client, formatDay(e.day), formatMoney(e.amountPaise), (e.amountPaise / 100).toFixed(2),
  ]));
  const shownTotal = `${shown.length} ${shown.length === 1 ? 'expense' : 'expenses'}${search ? ' found' : ''} · ${formatMoney(shown.reduce((n, e) => n + e.amountPaise, 0))}`;
  const spent = month.reduce((n, e) => n + e.amountPaise, 0);
  const received = advances.filter((a) => a.status === 'approved' && a.day >= monthStart).reduce((n, a) => n + a.amountPaise, 0);
  return (
    <>
    <PageTitle title="Expense"><p className="text-sm text-gray-600">{formatDay(day)}</p></PageTitle>
    {dashboard && (
      <section aria-label="Expense overview" className="mb-7">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3"><h2 className="section-title">Expense overview <span className="font-normal text-gray-500">· all staff</span></h2>
          <p className="text-sm text-gray-600">{formatRange(f)}{f.cut && ` (at most ${MAX_DAYS} days)`}</p></div>
        <DateChips on={f.preset} href={(p: Preset) => `/expense?${new URLSearchParams({ ...keep, range: p, ...(p === 'custom' ? { from: f.from, to: f.to } : {}) })}`} />
        {f.preset === 'custom' && (
          <Form key={`${f.from} ${f.to}`} action="/expense" scroll={false} className="mb-4">
            {Object.entries(keep).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<input type="hidden" name="range" value="custom" /><DateRange from={f.from} to={f.to} max={day} />
          </Form>
        )}
        <ExpenseDashboard data={dashboard} staffLink={(id) => `/reports/staff/${id}?${filterQuery(f)}`} listLink={`/reports?${filterQuery(f)}`} />
      </section>
    )}
    <div className="grid items-start gap-5 md:grid-cols-2">
      {waiting.length > 0 && (
        <section id="to-decide" className="card scroll-mt-20 p-4 md:col-span-2"><h2 className="section-title mb-3">Advance requests to decide</h2>
          <ul className="grid gap-3 md:grid-cols-2">{waiting.map((a) => (
            <li key={a.id} className="rounded-xl border border-gray-200 p-3 text-sm">
              <div className="flex justify-between gap-3"><b>{a.staff}</b><b className="tabular-nums">{formatMoney(a.amountPaise)}</b></div>
              <p className="text-xs wrap-anywhere text-gray-600">{whoAsked(a)}</p><p className="mt-1 break-words"><span className="text-gray-600">Purpose:</span> {a.reason}</p>
              <p className="mt-1 text-xs text-gray-600">{ADVANCE_KIND_NAME[a.kind]} · Requested {formatDay(a.day)}</p><Decide id={a.id} />
            </li>
          ))}</ul></section>
      )}
      <section className="card p-4">
        <h2 className="section-title mb-3">Daily Expense</h2>
        <ExpenseForm clients={clients} />
        <div className="mt-5"><SearchBox label={overview ? "Search everyone's expenses" : 'Search my expenses'} /></div>
        <ListDates name="mine" label="Dates of my expenses" first={search ? 'Last 12 months' : 'Today'} dates={dates} today={day} />
        {search || dates ? <p className="mt-3 text-sm text-gray-500">{shown.length ? shownTotal : search ? `No expense found for “${search}”.` : 'You added no expense in these dates.'}</p>
          : !today.length && <p className="mt-3 text-sm text-gray-500">No expenses added today.</p>}
        <ul aria-label={search ? 'Expenses found' : dates ? 'My expenses' : "Today's expenses"} className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200 empty:hidden">
          {shown.map((e) => (
            <ExpenseItem key={e.id} locked={e.day !== day || e.staffId !== viewer.id} mayDelete={deletesOwn(viewer.role)} clients={clients} expense={{
              id: e.id, category: e.category, type: e.type, amount: (e.amountPaise / 100).toFixed(2), money: formatMoney(e.amountPaise), details: e.details,
              clientId: e.clientId, label: `${search || dates ? `${formatDay(e.day)} · ${search && overview ? `${e.staff} · ` : ''}` : ''}${e.client ? `Client: ${e.client}` : CATEGORY_NAME[e.category]} · ${EXPENSE_TYPE_NAME[e.type]}`, billId: e.bill?.id ?? null, before: e.before, after: e.after,
            }} />
          ))}
        </ul>
        <dl className="mt-3 grid grid-cols-3 divide-x divide-gray-300 rounded-xl bg-gray-100 py-3 text-center">
          {[['Advance received', received], ['Spent this month', spent], ['Balance', received - spent]].map(([label, v]) => (
            <div key={label} className="flex flex-col-reverse justify-end"><dt className="text-xs text-gray-600">{label}</dt><dd className="text-xs font-extrabold tabular-nums min-[360px]:text-[13px] sm:text-base">{formatMoney(Number(v)).replace('₹-', '-₹')}</dd></div>
          ))}
        </dl>
      </section>
      <section className="card p-4">
        <h2 className="section-title mb-3">Advance</h2>
        <AdvanceForm />
        <div className="mt-5"><ListDates name="advances" label="Dates of my advance requests" first="Last 60 days" dates={advanceDates} today={day} /></div>
        {chosenAdvances?.length === 0 && <p className="text-sm text-gray-500">You asked for no advance in these dates.</p>}
        <ul className="-mb-2.5 divide-y divide-gray-200 empty:hidden">{(chosenAdvances ?? advances).map((a) => (
          <li key={a.id} className="flex justify-between gap-3 py-2.5 text-sm">
            <span className="min-w-0"><span className="block text-xs text-gray-600">{ADVANCE_KIND_NAME[a.kind]} · {formatDay(a.day)}</span><span className="break-words">{a.reason}</span></span>
            <span className="shrink-0 text-right"><b className="tabular-nums">{formatMoney(a.amountPaise)}</b>
              <span className={`block text-xs font-semibold ${LOOK[a.status]}`}>{ADVANCE_STATUS_NAME[a.status]}{a.decidedByName && ` by ${a.decidedByName}`}</span></span>
          </li>
        ))}</ul>
      </section>
    </div></>
  );
}
