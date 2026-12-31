import Link from 'next/link';
import { Fragment } from 'react';
import { addDays, localTime } from '@/lib/time.ts';
import { formatMoney } from '@/lib/work.ts';
import type { Cell, Table } from '@/server/summary.ts';

/** dayLink: where a row's day popup opens. Left out on the print page. */
export function DataTable({ table, dayLink }: { table: Table; dayLink?: (d: { staffId: string; day: string }) => string }) {
  if (!table.rows.length) return <p className="card px-3 py-8 text-center text-sm text-gray-600">Nothing to show for this filter.</p>;
  /** Grouped tables show the first column as a heading above its rows instead. */
  const skip = table.group ? 1 : 0;
  const columns = table.columns.slice(skip);
  /** Money and counts line up on the right. */
  const right = columns.map((c, j) => c.money || table.rows.every((r) => typeof r.cells[j + skip] === 'number'));
  const size = (value: Cell) => table.rows.filter((r) => r.cells[0] === value).length;
  const today = localTime(new Date()).day;
  /** "Thursday · Today" above a day's rows. */
  const dayNote = (day?: string) => day && [
    new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'UTC' }),
    day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : '',
  ].filter(Boolean).join(' · ');
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 print:overflow-visible print:rounded-none">
      <table className="w-full text-left text-xs print:text-[11px] print:[&_:is(td,th)]:px-1.5">
        <thead className="bg-gray-50 text-gray-600"><tr>{columns.map((c, j) => <th key={c.name} scope="col" className={`px-3 py-2.5 font-semibold whitespace-nowrap print:whitespace-normal ${right[j] ? 'text-right' : ''}`}>{c.name}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-200">
          {table.rows.map((r, i) => {
            const heading = table.group && (i === 0 || table.rows[i - 1].cells[0] !== r.cells[0]);
            return (
              <Fragment key={i}>
                {heading && (
                  <tr className="bg-gray-100 print:break-after-avoid">
                    <th scope="colgroup" colSpan={columns.length} className="px-3 py-2 text-left text-xs font-normal text-gray-600">
                      <span className="text-[13px] font-bold text-black">{r.cells[0]}</span>
                      {dayNote(r.day?.day) && <span> · {dayNote(r.day?.day)}</span>}
                      <span className="float-right">{size(r.cells[0])} {size(r.cells[0]) === 1 ? 'person' : 'people'}</span>
                    </th>
                  </tr>
                )}
                <tr className={r.alert ? 'bg-red-50' : ''}>
                  {r.cells.slice(skip).map((c, j) => {
                    const text = columns[j].money ? formatMoney(Math.round(Number(c) * 100)) : c;
                    return (
                      <td key={j} className={`px-3 py-2.5 align-top ${right[j] ? 'text-right tabular-nums' : ''} ${String(text).length > 40 ? 'min-w-56 break-words print:min-w-0' : 'whitespace-nowrap print:whitespace-normal'}`}>
                        {j === 0 && r.day && dayLink ? <Link scroll={false} className="font-semibold underline" href={dayLink(r.day)}>{text}</Link> : text}
                      </td>
                    );
                  })}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
