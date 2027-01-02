import { ChevronRight, Download } from 'lucide-react';
import Link from 'next/link';
import { Department } from './department.tsx';
import { formatMoney } from '@/lib/work.ts';
import type { Heads } from '@/server/people.ts';
import type { overview } from '@/server/summary.ts';

type Data = ReturnType<typeof overview>;

export function Card({ name, value, note, color = '' }: { name: string; value: string | number; note: string; color?: string }) {
  return (
    <div className="card flex min-w-0 flex-col px-3.5 py-3 last:odd:col-span-2 sm:last:odd:col-span-1">
      <dt className="text-[11px] font-semibold tracking-wide text-gray-500 uppercase">{name}</dt>
      <dd className={`mt-1 text-lg font-bold break-words tabular-nums ${color}`}>{value}</dd>
      <dd className="mt-1 text-[11px] text-gray-500">{note}</dd>
    </div>
  );
}

const Name = ({ children }: { children: string }) => <span className="mb-0.5 block text-[11px] text-gray-500 sm:hidden">{children}</span>;

export function OverviewReport({ data, heads, showMoney, showIdle, idleLink, excelLink, pdfLink, staffLink }: {
  data: Data; heads: Heads; showMoney: boolean; showIdle: boolean; idleLink: string; excelLink: string; pdfLink: string; staffLink: (id: string) => string;
}) {
  const { totals: t } = data;
  const busy = data.rows.filter((r) => !r.idle);
  const idle = data.rows.length - busy.length;
  const rows = showIdle ? data.rows : busy;
  const grid = showMoney ? 'sm:grid-cols-[1.7fr_1.6fr_0.5fr_0.85fr_0.85fr_1rem]' : 'sm:grid-cols-[1.7fr_1.6fr_0.5fr_1rem]';
  return (
    <>
      <dl className={`mb-6 grid grid-cols-2 gap-3 ${showMoney ? 'sm:grid-cols-5' : 'sm:grid-cols-3'}`}>
        <Card name="Active staff" value={busy.length} note={`${idle} inactive in these dates`} />
        <Card name="Reports" value={t.onTime + t.late} note={`${t.onTime} on time · ${t.late} late · ${t.missed} missed`} color="text-blue-700" />
        <Card name="Tasks" value={`${t.done} / ${t.tasks}`} note="completed / assigned" color="text-green-700" />
        {showMoney && <Card name="Expense" value={formatMoney(t.spent)} note={t.noBill === 1 ? '1 bill missing' : `${t.noBill} bills missing`} />}
        {showMoney && <Card name="Advance (income)" value={formatMoney(t.advance)} note="approved advances" color="text-green-700" />}
      </dl>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="section-title">Staff wise <span className="font-normal text-gray-500">({rows.length})</span></h2>
        <p className="flex items-center gap-2">
          {idle > 0 && <Link scroll={false} href={idleLink} className="tap py-1 text-xs text-gray-600 underline">{showIdle ? 'Hide' : 'Show'} {idle} inactive</Link>}
          <a className="chip font-semibold text-black" href={excelLink}><Download className="size-3.5" aria-hidden />Excel</a>
          <a className="chip font-semibold text-black" href={pdfLink} target="_blank">PDF</a>
        </p>
      </div>
      {!rows.length ? <p className="card px-3 py-8 text-center text-sm text-gray-600">Nothing to show for this filter.</p> : (
        <div className="card overflow-hidden text-xs">
          <div aria-hidden className={`hidden gap-3 border-b border-gray-200 bg-gray-50 px-3 py-2 text-gray-600 sm:grid ${grid}`}>
            <span>Staff</span><span>Reports</span><span>Tasks</span>{showMoney && <><span className="text-right">Expense</span><span className="text-right">Advance</span></>}<span />
          </div>
          <ul className="divide-y divide-gray-200">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={staffLink(r.id)} className={`grid grid-cols-3 gap-3 px-3 py-3 hover:bg-gray-50 sm:items-center ${grid}`}>
                  <span className="relative col-span-3 min-w-0 pr-6 sm:col-span-1 sm:pr-0">
                    <span className="block text-sm font-medium break-words sm:text-[13px]">{r.name}</span>
                    <span className="block text-[11px] text-gray-500"><Department person={r} name={r.department} heads={heads} />{!r.active && ' · Switched off'}</span>
                    <ChevronRight className="absolute top-2 right-0 size-4 text-gray-400 sm:hidden" aria-hidden />
                  </span>
                  <span className="col-span-3 sm:col-span-1"><Name>Reports</Name><b className="font-semibold text-blue-700">{r.onTime}</b> on time · <b className="font-semibold text-red-600">{r.late}</b> late · {r.missed} missed</span>
                  <span className="tabular-nums"><Name>Tasks</Name><b className="text-green-700">{r.done}</b> <span className="text-gray-500">/ {r.tasks}</span></span>
                  {showMoney && <span className="font-medium tabular-nums sm:text-right"><Name>Expense</Name>{r.spent ? formatMoney(r.spent) : <span className="text-gray-400">—</span>}</span>}
                  {showMoney && <span className="font-medium text-green-700 tabular-nums sm:text-right"><Name>Advance</Name>{r.advance ? formatMoney(r.advance) : <span className="text-gray-400">—</span>}</span>}
                  <ChevronRight className="hidden size-4 text-gray-400 sm:block" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
