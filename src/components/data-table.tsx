import Link from 'next/link';
import { formatMoney } from '@/lib/work.ts';
import type { Table } from '@/server/summary.ts';

/** dayLink: where a row's day popup opens. Left out on the print page. */
export function DataTable({ table, dayLink }: { table: Table; dayLink?: (d: { staffId: string; day: string }) => string }) {
  if (!table.rows.length) return <p className="card px-3 py-8 text-center text-sm text-gray-600">Nothing to show for this filter.</p>;
  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 print:overflow-visible print:rounded-none">
      <table className="w-full text-left text-xs print:text-[11px] print:[&_:is(td,th)]:px-1.5">
        <thead className="bg-gray-50 text-gray-600"><tr>{table.columns.map((c) => <th key={c.name} scope="col" className={`px-3 py-2.5 font-semibold whitespace-nowrap print:whitespace-normal ${c.money ? 'text-right' : ''}`}>{c.name}</th>)}</tr></thead>
        <tbody className="divide-y divide-gray-200">
          {table.rows.map((r, i) => (
            <tr key={i} className={r.alert ? 'bg-red-50' : ''}>
              {r.cells.map((c, j) => {
                const text = table.columns[j].money ? formatMoney(Math.round(Number(c) * 100)) : c;
                return (
                  <td key={j} className={`px-3 py-2.5 align-top ${table.columns[j].money ? 'text-right tabular-nums' : ''} ${String(text).length > 40 ? 'min-w-56 break-words print:min-w-0' : 'whitespace-nowrap print:whitespace-normal'}`}>
                    {j === 0 && r.day && dayLink ? <Link scroll={false} className="font-semibold underline" href={dayLink(r.day)}>{text}</Link> : text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
