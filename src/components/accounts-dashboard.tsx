import Form from 'next/form';
import Link from 'next/link';
import { formatDay } from '@/lib/time.ts';
import { formatMoney } from '@/lib/work.ts';
import { MONTH_PRESETS, type Accounts, type MonthFilter, type MonthPreset } from '@/server/accounts.ts';
import { Bars } from './expense-dashboard.tsx';
import { Card } from './overview-report.tsx';

/** Minus before the sign: -₹500. */
const signed = (paise: number) => formatMoney(paise).replace('₹-', '-₹');
const SERIES = [['advance', 'Advances given', 'bg-[#008a17]'], ['spent', 'Expenses', 'bg-blue-600']] as const;
const monthName = (m: string) => formatDay(`${m}-01`).split(' ').slice(1).join(' ');

type Filter = MonthFilter & { href: (p: `${MonthPreset}`) => string; /** The dates of the page, sent along. */ keep: Record<string, string> };

/** Two bars a month on one scale, each with its amount. It has its own dates. */
function Months({ months, filter: f }: { months: Accounts['months']; filter: Filter }) {
  const [first, last] = [f.list[0], f.list[f.list.length - 1]];
  const most = Math.max(1, ...months.flatMap((m) => [m.advance, m.spent]));
  return (
    <section className="card p-4 md:col-span-2" aria-label="Month by month">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"><h2 className="text-sm font-bold">Month by month <span className="font-normal text-gray-500">· {first === last ? monthName(first) : `${monthName(first)} – ${monthName(last)}`}</span></h2>
        <ul className="flex gap-4 text-xs text-gray-700">{SERIES.map(([k, name, color]) => <li key={k} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-sm ${color}`} aria-hidden />{name}</li>)}</ul></div>
      <nav aria-label="Months" className="mb-3 grid grid-cols-4 gap-2 sm:flex">
        {(['3', '6', '12', 'custom'] as const).map((p) => (
          <Link key={p} scroll={false} href={f.href(p)} aria-current={p === f.preset ? 'true' : undefined}
            className={`flex min-h-10 items-center justify-center rounded-full border px-1 py-1.5 text-xs font-medium whitespace-nowrap sm:min-h-0 sm:px-3.5 ${p === f.preset ? 'border-black bg-black text-white' : 'border-gray-300 hover:border-black'}`}>{MONTH_PRESETS[p]}</Link>
        ))}
      </nav>
      {f.preset === 'custom' && (
        <Form key={`${first} ${last}`} action="/accounts" scroll={false} className="mb-4 grid grid-cols-2 items-end gap-2 sm:flex">
          {Object.entries(f.keep).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<input type="hidden" name="months" value="custom" />
          {([['mfrom', 'From', first], ['mto', 'To', last]] as const).map(([name, label, v]) => (
            <label key={name} className="min-w-0"><span className="label">{label}</span>
              <select className="input" name={name} defaultValue={v}>{[...f.all].reverse().map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select></label>
          ))}
          <button className="btn-light max-sm:col-span-2">Show</button>
        </Form>
      )}
      <ul className="space-y-3 text-xs">
        {months.map((m) => (
          <li key={m.month} className="grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-2">
            <span className="text-gray-600">{monthName(m.month)}</span>
            <div className="space-y-0.5">
              {SERIES.map(([k, name, color]) => (
                <div key={k} title={`${name}, ${monthName(m.month)}: ${formatMoney(m[k])}`} className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-2">
                  <div className="h-2.5">{m[k] > 0 && <div className={`h-full min-w-0.5 rounded-r ${color}`} style={{ width: `${(m[k] / most) * 100}%` }} />}</div>
                  <span className="text-right font-medium tabular-nums"><span className="sr-only">{name} </span>{formatMoney(m[k])}</span>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const COLS = 'sm:grid-cols-[minmax(0,1.6fr)_1fr_1fr_0.6fr_1fr]';
const Name = ({ children }: { children: string }) => <span className="mb-0.5 block text-[11px] font-normal text-gray-500 sm:hidden">{children}</span>;

function People({ data: d, staffLink }: { data: Accounts; staffLink: (id: string) => string }) {
  const line = (x: { advance: number; spent: number; noBill: number; balance: number }) => (
    <>
      <span className="sm:text-right"><Name>Advance</Name>{formatMoney(x.advance)}</span>
      <span className="sm:text-right"><Name>Spent</Name>{formatMoney(x.spent)}</span>
      <span className={`sm:text-right ${x.noBill ? 'font-semibold text-red-600' : ''}`}><Name>No bill</Name>{x.noBill}</span>
      <span className={`font-semibold sm:text-right ${x.balance < 0 ? 'text-red-600' : ''}`}><Name>Balance</Name>{signed(x.balance)}</span>
    </>
  );
  const row = `grid grid-cols-2 gap-x-3 gap-y-2 px-4 py-3 tabular-nums ${COLS}`;
  return (
    <section className="card overflow-hidden text-sm md:col-span-2" aria-label="Staff accounts">
      <div className="px-4 pt-4 pb-2"><h2 className="text-sm font-bold">Staff accounts</h2>
        <p className="mt-0.5 text-xs text-gray-600">Balance is advance minus spent. Below zero, the person spent more than the advance.</p></div>
      {!d.people.length ? <p className="px-4 pb-4 text-gray-500">No advance or expense in these dates.</p> : (
        <>
          <div aria-hidden className={`hidden gap-x-3 border-b border-gray-200 px-4 py-2 text-[11px] font-semibold text-gray-500 sm:grid ${COLS}`}>
            <span>Staff</span>{['Advance', 'Spent', 'No bill', 'Balance'].map((n) => <span key={n} className="text-right">{n}</span>)}</div>
          <ul className="divide-y divide-gray-200">
            {d.people.map((p) => (
              <li key={p.id} className={row}>
                <span className="max-sm:col-span-2"><Link href={staffLink(p.id)} className="tap font-semibold wrap-anywhere underline">{p.name}</Link>{p.department && <span className="block text-xs text-gray-600">{p.department}</span>}</span>
                {line(p)}
              </li>
            ))}
            <li className={`${row} bg-gray-100 font-semibold`}><span className="max-sm:col-span-2">Total</span>{line(d)}</li>
          </ul>
        </>
      )}
    </section>
  );
}

export function AccountsDashboard({ data: d, months, staffLink, listLink }: { data: Accounts; months: Filter; staffLink: (id: string) => string; listLink: string }) {
  return (
    <>
      <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card name="Advances given" value={formatMoney(d.advance)} note={`salary ${formatMoney(d.salary)}, other ${formatMoney(d.other)}`} color={d.advance ? 'text-green-700' : ''} />
        <Card name="Expenses" value={formatMoney(d.spent)} note={`${d.count} ${d.count === 1 ? 'entry' : 'entries'}`} />
        <Card name="Balance" value={signed(d.balance)} note={d.balance < 0 ? 'spent more than the advances' : 'advances minus expenses'} color={d.balance < 0 ? 'text-red-600' : ''} />
        <Card name="Bills missing" value={d.noBill} note={d.noBill ? `worth ${formatMoney(d.noBillPaise)}` : 'every expense has its bill'} color={d.noBill ? 'text-red-600' : ''} />
      </dl>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <People data={d} staffLink={staffLink} />
        <Months months={d.months} filter={months} />
        <Bars title="Expenses by department" list={d.departments} total={d.spent} empty="Nothing was spent in these dates." />
        <Bars title="Expenses by category" list={d.categories} total={d.spent} empty="Nothing was spent in these dates." />
        <section className="card p-4 md:col-span-2" aria-label="Latest entries">
          <h2 className="text-sm font-bold">Latest entries</h2>
          {!d.entries.length && <p className="mt-2 text-sm text-gray-500">No advance or expense in these dates.</p>}
          <ul className="mt-1 -mb-2.5 divide-y divide-gray-200 text-sm empty:hidden">
            {d.entries.map((e) => (
              <li key={e.id} className="flex justify-between gap-3 py-2.5">
                <span className="min-w-0 wrap-anywhere"><Link href={staffLink(e.staffId)} className="tap font-semibold underline">{e.staff}</Link>: {e.text}<span className="block text-xs text-gray-600">{formatDay(e.day)} · {e.what}</span></span>
                <span className="shrink-0 text-right"><b className="tabular-nums">{formatMoney(e.paise)}</b><span className={`block text-xs font-semibold ${e.kind === 'advance' ? 'text-green-700' : 'text-gray-600'}`}>{e.kind === 'advance' ? 'Advance given' : 'Expense'}</span></span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="mt-3 text-right text-sm"><Link href={listLink} className="tap py-1 font-semibold underline">See every expense and advance in a table</Link></p>
    </>
  );
}
