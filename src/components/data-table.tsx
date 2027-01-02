import Link from 'next/link';
import { Fragment } from 'react';
import { DeleteButton } from './delete-button.tsx';
import { addDays, localTime } from '@/lib/time.ts';
import { formatMoney } from '@/lib/work.ts';
import type { Cell, Table } from '@/server/summary.ts';

/** On phones each row becomes a block (`stack` in globals.css). The roles keep it a table for screen readers. dayLink: where a row's day popup opens. Left out on the print page. */
export function DataTable({ table, dayLink, clientLink, mayDelete = false }: { table: Table; /** Where a client's popup opens. */ clientLink?: (id: string) => string; mayDelete?: boolean; dayLink?: (d: { staffId: string; day: string }) => string }) {
  if (!table.rows.length) return <p className="card px-3 py-8 text-center text-sm text-gray-600">Nothing to show for this filter.</p>;
  /** Grouped tables show the first column as a heading above its rows instead. */
  const skip = table.group ? 1 : 0;
  const columns = table.columns.slice(skip);
  const deletes = mayDelete && table.rows.some((r) => r.record);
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
      <table role="table" className="stack w-full text-left text-xs print:text-[11px] print:[&_:is(td,th)]:px-1.5">
        <thead role="rowgroup" className="bg-gray-50 text-gray-600"><tr role="row">{columns.map((c, j) => <th key={c.name} role="columnheader" scope="col" className={`px-3 py-2.5 font-semibold whitespace-nowrap print:whitespace-normal ${right[j] ? 'text-right' : ''}`}>{c.name}</th>)}{deletes && <th role="columnheader" scope="col" className="px-3 py-2.5"><span className="sr-only">Delete</span></th>}</tr></thead>
        <tbody role="rowgroup" className="divide-y divide-gray-200">
          {table.rows.map((r, i) => {
            const heading = table.group && (i === 0 || table.rows[i - 1].cells[0] !== r.cells[0]);
            return (
              <Fragment key={i}>
                {heading && (
                  <tr role="row" className="bg-gray-100 print:break-after-avoid">
                    <th role="rowheader" scope="colgroup" colSpan={columns.length + Number(deletes)} className="px-3 py-2 text-left text-xs font-normal text-gray-600">
                      <span className="text-[13px] font-bold text-black">{r.cells[0]}</span>
                      {dayNote(r.day?.day) && <span> · {dayNote(r.day?.day)}</span>}
                      <span className="float-right">{size(r.cells[0])} {size(r.cells[0]) === 1 ? 'person' : 'people'}</span>
                    </th>
                  </tr>
                )}
                <tr role="row" className={r.alert ? 'bg-red-50' : ''}>
                  {r.cells.slice(skip).map((c, j) => {
                    const text = columns[j].money ? formatMoney(Math.round(Number(c) * 100)) : c;
                    const href = j !== 0 ? undefined : r.day ? dayLink?.(r.day) : r.record?.kind === 'client' ? clientLink?.(r.record.id) : undefined;
                    return (
                      <td key={j} role="cell" data-name={columns[j].name} className={`px-3 py-2.5 align-top ${right[j] ? 'text-right tabular-nums' : ''} ${String(text).length > 40 ? 'wide min-w-56 break-words print:min-w-0' : 'whitespace-nowrap print:whitespace-normal'}`}>
                        {href ? <Link scroll={false} prefetch={false} className="tap font-semibold underline" href={href}>{text}</Link> : text}
                      </td>
                    );
                  })}
                  {deletes && <td role="cell" data-name="" className="px-3 py-1.5 text-right align-top">{r.record && <DeleteButton {...r.record} />}</td>}
                </tr>
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
