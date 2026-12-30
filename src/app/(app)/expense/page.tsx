import type { Metadata } from 'next';
import { getDb } from '@/db/index.ts';
import { addDays, formatDay, localTime } from '@/lib/time.ts';
import { ADVANCE_KIND_NAME, ADVANCE_STATUS_NAME, CATEGORY_NAME, EXPENSE_TYPE_NAME, formatMoney } from '@/lib/work.ts';
import { PageTitle } from '@/components/page-title.tsx';
import { listClients } from '@/server/clients.ts';
import { advancesToDecide, listExpenses, myAdvances } from '@/server/money.ts';
import { requireViewer } from '@/server/session.ts';
import { AdvanceForm, Decide, ExpenseForm, ExpenseItem } from './forms.tsx';

export const metadata: Metadata = { title: 'Expense' };
const LOOK = { pending: 'text-amber-800', approved: 'text-green-800', rejected: 'text-red-700' };

export default async function ExpensePage() {
  const viewer = await requireViewer();
  const db = await getDb();
  const { day } = localTime(new Date());
  const monthStart = `${day.slice(0, 7)}-01`;
  const [month, clients, advances, waiting] = await Promise.all([
    listExpenses(db, viewer, { from: monthStart, to: day, staffId: viewer.id }), listClients(db),
    myAdvances(db, viewer, addDays(day, -60)), advancesToDecide(db, viewer),
  ]);
  const today = month.filter((e) => e.day === day);
  const spent = month.reduce((n, e) => n + e.amountPaise, 0);
  const received = advances.filter((a) => a.status === 'approved' && a.day >= monthStart).reduce((n, a) => n + a.amountPaise, 0);
  return (
    <>
    <PageTitle title="Expense"><p className="text-sm text-gray-600">{formatDay(day)}</p></PageTitle>
    <div className="grid items-start gap-5 md:grid-cols-2">
            {waiting.length > 0 && (
        <section className="card p-4 md:col-span-2"><h2 className="section-title mb-3">Advance requests to decide</h2>
          <ul className="grid gap-3 md:grid-cols-2">{waiting.map((a) => (
            <li key={a.id} className="rounded-xl border border-gray-200 p-3 text-sm">
              <div className="flex justify-between gap-3"><b>{a.staff}</b><b className="tabular-nums">{formatMoney(a.amountPaise)}</b></div>
              <p className="text-xs text-gray-600">{ADVANCE_KIND_NAME[a.kind]} · {formatDay(a.day)}</p><p className="mt-1 break-words">{a.reason}</p><Decide id={a.id} />
            </li>
          ))}</ul></section>
      )}
      <section className="card p-4">
        <h2 className="section-title mb-3">Daily Expense</h2>
        <ExpenseForm clients={clients} />
        {!today.length && <p className="mt-3 text-sm text-gray-500">No expenses added today.</p>}
        <ul aria-label="Today's expenses" className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200 empty:hidden">
          {today.map((e) => (
            <ExpenseItem key={e.id} clients={clients} expense={{
              id: e.id, category: e.category, type: e.type, amount: (e.amountPaise / 100).toFixed(2), money: formatMoney(e.amountPaise), details: e.details,
              clientId: e.clientId, label: `${e.client ? `Client: ${e.client}` : CATEGORY_NAME[e.category]} · ${EXPENSE_TYPE_NAME[e.type]}`, billId: e.bill?.id ?? null,
            }} />
          ))}
        </ul>
        <dl className="mt-3 grid grid-cols-3 divide-x divide-gray-300 rounded-xl bg-gray-100 py-3 text-center">
          {[['Advance received', received], ['Spent this month', spent], ['Balance', received - spent]].map(([label, v]) => (
            <div key={label} className="flex flex-col-reverse justify-end"><dt className="text-xs text-gray-600">{label}</dt><dd className="text-sm font-extrabold tabular-nums sm:text-base">{formatMoney(Number(v)).replace('₹-', '-₹')}</dd></div>
          ))}
        </dl>
      </section>
      <section className="card p-4">
        <h2 className="section-title mb-3">Advance</h2>
        <AdvanceForm />
        <ul className="mt-3 -mb-2.5 divide-y divide-gray-200 empty:hidden">{advances.map((a) => (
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
