import Link from 'next/link';
import { formatDay, localTime } from '@/lib/time.ts';
import { ADVANCE_KIND_NAME, ADVANCE_STATUS_NAME, formatMoney } from '@/lib/work.ts';
import type { AdvanceView } from '@/server/money.ts';
import type { Share, Spending } from '@/server/spending.ts';
import { Card } from './overview-report.tsx';

const TOP = 8;
const times = (n: number) => `${n} ${n === 1 ? 'expense' : 'expenses'}`;

/** Bars from one line, longest first, each with its amount. Past the first eight the rest is one line. */
export function Bars({ title, list, total, href, empty }: { title: string; list: Share[]; total: number; href?: (id: string) => string; empty: string }) {
  const rest = list.slice(TOP);
  const rows = rest.length < 2 ? list : [...list.slice(0, TOP), { id: '', name: `${rest.length} others`, paise: rest.reduce((n, x) => n + x.paise, 0), count: rest.reduce((n, x) => n + x.count, 0) }];
  const most = Math.max(1, ...rows.map((r) => r.paise));
  return (
    <section className="card p-4" aria-label={title}>
      <h3 className="mb-2.5 text-sm font-bold">{title}</h3>
      {!rows.length && <p className="text-sm text-gray-500">{empty}</p>}
      <ul className="space-y-2.5 text-xs">
        {rows.map((r) => (
          <li key={r.id} title={`${r.name}: ${formatMoney(r.paise)} · ${times(r.count)}`}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 wrap-anywhere">{href && r.id ? <Link href={href(r.id)} className="tap font-medium underline">{r.name}</Link> : r.name}
                <span className="text-gray-500"> · {Math.round((r.paise / Math.max(1, total)) * 100)}%</span></span>
              <b className="shrink-0 font-semibold tabular-nums">{formatMoney(r.paise)}</b>
            </div>
            <div className="mt-1 h-2"><div className="h-full min-w-0.5 rounded-r bg-blue-600" style={{ width: `${(r.paise / most) * 100}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One column a day. Pointing at a day, or reaching it with the keyboard, shows its amount. */
function PerDay({ days }: { days: Spending['days'] }) {
  const most = Math.max(...days.map((d) => d.paise));
  const top = days.find((d) => d.paise === most);
  return (
    <section className="card p-4 md:col-span-2" aria-label="Day by day">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3"><h3 className="text-sm font-bold">Day by day</h3>
        {most > 0 && top && <p className="text-xs text-gray-600">Highest: {formatMoney(most)} on {formatDay(top.day)}</p>}</div>
      {most === 0 ? <p className="mt-2 text-sm text-gray-500">Nothing was spent in these dates.</p> : (
        <>
          <ol className="mt-9 flex h-28 items-end border-b border-gray-300">
            {days.map((d, i) => {
              const side = i < days.length / 3 ? 'left-0' : i >= (days.length * 2) / 3 ? 'right-0' : 'left-1/2 -translate-x-1/2';
              const text = `${formatDay(d.day)}: ${formatMoney(d.paise)}`;
              return (
                <li key={d.day} tabIndex={d.paise ? 0 : undefined} aria-label={`${text}, ${times(d.count)}`} className="group relative flex h-full min-w-0 flex-1 items-end justify-center px-px outline-none hover:bg-gray-100 focus-visible:bg-gray-100">
                  {d.paise > 0 && <span className="block w-full max-w-6 rounded-t bg-blue-600 group-hover:bg-blue-800 group-focus:bg-blue-800" style={{ height: `max(2px, ${(d.paise / most) * 100}%)` }} />}
                  <span aria-hidden className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden rounded-lg bg-black px-2 py-1 text-[11px] whitespace-nowrap text-white group-hover:block group-focus:block ${side}`}>{text}{d.count > 0 && ` · ${times(d.count)}`}</span>
                </li>
              );
            })}
          </ol>
          <p aria-hidden className="mt-1 flex justify-between text-[11px] text-gray-500"><span>{formatDay(days[0].day)}</span><span>{formatDay(days[days.length - 1].day)}</span></p>
        </>
      )}
    </section>
  );
}

/** Designation, department and phone of the person who asked. */
export const whoAsked = (a: AdvanceView) => [a.designation, a.department, a.phone].filter(Boolean).join(' · ');

function Advances({ title, list, empty, staffLink }: { title: string; list: AdvanceView[]; empty: string; staffLink: (id: string) => string }) {
  return (
    <section className="card p-4" aria-label={title}>
      <h3 className="flex items-baseline justify-between gap-3 text-sm font-bold"><span>{title} <span className="font-normal text-gray-500">· {list.length}</span></span>
        {list.length > 0 && <span className="tabular-nums">{formatMoney(list.reduce((n, a) => n + a.amountPaise, 0))}</span>}</h3>
      {!list.length && <p className="mt-2.5 text-sm text-gray-500">{empty}</p>}
      <ul tabIndex={list.length > 4 ? 0 : undefined} className="mt-1 -mb-2.5 max-h-96 divide-y divide-gray-200 overflow-y-auto empty:hidden">
        {list.map((a) => (
          <li key={a.id} className="py-2.5 text-sm">
            <div className="flex items-baseline justify-between gap-3"><Link href={staffLink(a.staffId)} className="tap min-w-0 font-semibold wrap-anywhere underline">{a.staff}</Link>
              <b className="shrink-0 tabular-nums">{formatMoney(a.amountPaise)}</b></div>
            <p className="text-xs wrap-anywhere text-gray-600">{whoAsked(a)}</p>
            <p className="mt-1 wrap-anywhere"><span className="text-gray-600">Purpose:</span> {a.reason}</p>
            <p className="mt-1 text-xs text-gray-600">{ADVANCE_KIND_NAME[a.kind]} · Requested {formatDay(a.day)}</p>
            {a.status !== 'pending' && <p className={`text-xs font-semibold ${a.status === 'approved' ? 'text-green-800' : 'text-red-700'}`}>
              {ADVANCE_STATUS_NAME[a.status]}{a.decidedByName && ` by ${a.decidedByName}`}{a.decidedAt && ` on ${formatDay(localTime(a.decidedAt).day)}`}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ExpenseDashboard({ data: d, staffLink, listLink }: { data: Spending; staffLink: (id: string) => string; listLink: string }) {
  return (
    <>
      <dl className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card name="Total spent" value={formatMoney(d.total)} note={`${times(d.count)} by ${d.staff.length} ${d.staff.length === 1 ? 'person' : 'people'}`} />
        <Card name="Bills missing" value={d.noBill} note={d.noBill ? `worth ${formatMoney(d.noBillPaise)}` : 'every expense has its bill'} color={d.noBill ? 'text-red-600' : ''} />
        <Card name="Advances approved" value={formatMoney(d.approved)} note="salary and other advances" />
        <Card name="Advances waiting" value={d.waiting} note={d.waiting ? `worth ${formatMoney(d.waitingPaise)}` : 'nothing to decide'} />
      </dl>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <Advances title="Advances requested" list={d.advances.pending} empty="No request is waiting in these dates." staffLink={staffLink} />
        <Advances title="Advances approved" list={d.advances.approved} empty="No advance asked for in these dates is approved." staffLink={staffLink} />
        {d.advances.rejected.length > 0 && <Advances title="Advances rejected" list={d.advances.rejected} empty="" staffLink={staffLink} />}
        {d.days.length > 1 && <PerDay days={d.days} />}
        <Bars title="By staff" list={d.staff} total={d.total} href={staffLink} empty="Nothing was spent in these dates." />
        <Bars title="By type" list={d.types} total={d.total} empty="Nothing was spent in these dates." />
        <Bars title="By category" list={d.categories} total={d.total} empty="Nothing was spent in these dates." />
        <Bars title="By client" list={d.clients} total={d.total} empty="No expense for a client in these dates." />
      </div>
      <p className="mt-3 text-right text-sm"><Link href={listLink} className="tap py-1 font-semibold underline">See every expense in a table</Link></p>
    </>
  );
}
