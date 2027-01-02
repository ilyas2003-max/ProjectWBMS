import Link from 'next/link';
import { codeOf, splitPhone } from '@/lib/countries.ts';
import { SLOT_NAME } from '@/lib/rules.ts';
import { formatDay, formatTime, localTime } from '@/lib/time.ts';
import { EXPENSE_TYPE_NAME, formatMoney, TASK_STATUS_NAME } from '@/lib/work.ts';
import type { ClientInfo } from '@/server/clients.ts';
import type { ReportData } from '@/server/summary.ts';
import { FileLinks } from './file-links.tsx';
import { ReportPill } from './status.tsx';

/** One client, and what was done for them in the chosen dates. data is already limited to what the viewer may see. */
export function ClientDetail({ client, data, range, dayLink }: { client: ClientInfo; data: ReportData; range: string; dayLink: (d: { staffId: string; day: string }) => string }) {
  const has = (x: { clientIds: string[] }) => x.clientIds.includes(client.id);
  const reports = data.days.flatMap((d) => d.reports.filter(has).map((r) => ({ ...r, day: d.day, staff: d.staff })));
  const tasks = data.tasks.filter(has);
  const expenses = data.showMoney ? data.expenses.filter((e) => e.clientId === client.id) : [];
  const { country, rest } = splitPhone(client.phone ?? '');
  const phone = country ? `+${codeOf(country)} ${rest}` : rest;
  return (
    <>
      <h1 className="text-lg leading-tight font-bold wrap-anywhere">{client.name}</h1>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
        <div><dt className="text-xs text-gray-600">Phone</dt><dd className="font-semibold">{phone ? <a className="tap underline" href={`tel:${phone.replace(/\s/g, '')}`}>{phone}</a> : 'Not added'}</dd></div>
        <div><dt className="text-xs text-gray-600">Country</dt><dd className="font-semibold">{country || '—'}</dd></div>
        <div><dt className="text-xs text-gray-600">Added on</dt><dd className="font-semibold">{formatDay(localTime(client.createdAt).day)}</dd></div>
        <div><dt className="text-xs text-gray-600">Work shown for</dt><dd className="font-semibold">{range}</dd></div>
      </dl>
      <h2 className="small-title">Daily reports ({reports.length})</h2>
      {!reports.length && <p className="text-sm text-gray-600">No reports for this client in these dates.</p>}
      <ul className="space-y-2.5">{reports.map((r) => (
        <li key={r.id} className="rounded-xl border border-gray-200 p-3 text-sm">
          <div className="flex items-center justify-between gap-2"><span><Link scroll={false} className="tap font-semibold underline" href={dayLink({ staffId: r.staff.id, day: r.day })}>{r.staff.name}</Link>
            <span className="block text-xs text-gray-600">{formatDay(r.day)} · {SLOT_NAME[r.slot]}</span></span>
            <ReportPill status={r.status} time={r.submittedAt ? formatTime(r.submittedAt) : undefined} /></div>
          <p className="mt-1.5 break-words whitespace-pre-wrap">{r.text}</p>
          <FileLinks files={r.photos} />
        </li>
      ))}</ul>
      <h2 className="small-title">Tasks ({tasks.length})</h2>
      {!tasks.length && <p className="text-sm text-gray-600">No tasks for this client in these dates.</p>}
      <ul className="divide-y divide-gray-200 text-sm">{tasks.map((t, i) => (
        <li key={`${t.id} ${i}`} className="flex justify-between gap-3 py-2"><span className="min-w-0 wrap-anywhere">{t.title}<span className="block text-xs text-gray-600">{formatDay(t.day)} · {t.target}</span></span>
          <span className={`shrink-0 text-xs font-semibold ${t.status === 'completed' ? 'text-green-700' : 'text-gray-600'}`}>{TASK_STATUS_NAME[t.status]}</span></li>
      ))}</ul>
      {data.showMoney && <>
        <h2 className="small-title">Expenses ({expenses.length})</h2>
        {!expenses.length && <p className="text-sm text-gray-600">No expenses for this client in these dates.</p>}
        <ul className="divide-y divide-gray-200 text-sm">{expenses.map((e) => (
          <li key={e.id} className="flex items-start justify-between gap-3 py-2"><span className="min-w-0 wrap-anywhere">{e.details}<span className="block text-xs text-gray-600">{formatDay(e.day)} · {e.staff} · {EXPENSE_TYPE_NAME[e.type]}</span></span>
            <span className="shrink-0 text-right font-semibold tabular-nums">{formatMoney(e.amountPaise)}
              {e.bill ? <a className="tap block text-xs font-normal underline" href={`/files/${e.bill.id}`} target="_blank" rel="noreferrer">Bill</a> : <span className="block text-xs text-red-600">No bill</span>}</span></li>
        ))}</ul>
        {expenses.length > 0 && <p className="mt-2 text-right text-sm font-bold">Total {formatMoney(expenses.reduce((n, e) => n + e.amountPaise, 0))}</p>}
      </>}
    </>
  );
}
