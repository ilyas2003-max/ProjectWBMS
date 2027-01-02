import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getDb } from '@/db/index.ts';
import { homeFor, seesAccounts } from '@/lib/roles.ts';
import { localTime } from '@/lib/time.ts';
import { formatMoney } from '@/lib/work.ts';
import { AccountsDashboard } from '@/components/accounts-dashboard.tsx';
import { DateChips } from '@/components/date-chips.tsx';
import { DateRange } from '@/components/date-range.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { accounts, readMonths, type MonthPreset } from '@/server/accounts.ts';
import { filterQuery, formatRange, MAX_DAYS, readFilter, type Preset } from '@/server/filter.ts';
import { advancesToDecide } from '@/server/money.ts';
import { requireViewer } from '@/server/session.ts';

export const metadata: Metadata = { title: 'Accounts' };

export default async function AccountsPage({ searchParams }: PageProps<'/accounts'>) {
  const viewer = await requireViewer();
  if (!seesAccounts(viewer.role)) redirect(homeFor(viewer.role));
  const db = await getDb();
  const { day } = localTime(new Date());
  const q = await searchParams;
  const m = readMonths(q, day);
  const f = { ...readFilter(q, day), tab: 'expenses' as const, staffId: undefined, departmentId: undefined };
  const [data, waiting] = await Promise.all([accounts(db, viewer, f, m.list), advancesToDecide(db, viewer)]);
  // The page and its month chart have their own dates; choosing one keeps the other.
  const dates = (p: Preset): Record<string, string> => ({ range: p, ...(p === 'custom' ? { from: f.from, to: f.to } : {}) });
  const chart = (p: `${MonthPreset}`): Record<string, string> => ({ months: p, ...(p === 'custom' ? { mfrom: m.list[0], mto: m.list[m.list.length - 1] } : {}) });
  const address = (x: Record<string, string>) => `/accounts?${new URLSearchParams(x)}`;
  return (
    <>
      <PageTitle title="Accounts overview"><p className="text-sm text-gray-600">{formatRange(f)}{f.cut && ` (at most ${MAX_DAYS} days)`}</p></PageTitle>
      {waiting.length > 0 && (
        <p className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm">
          <span><b>{waiting.length} advance {waiting.length === 1 ? 'request' : 'requests'}</b> to decide, worth {formatMoney(waiting.reduce((n, a) => n + a.amountPaise, 0))}</span>
          <Link href="/expense#to-decide" className="tap py-1 font-semibold underline">Approve or reject</Link>
        </p>
      )}
      <DateChips on={f.preset} href={(p: Preset) => address({ ...dates(p), ...chart(m.preset) })} />
      {f.preset === 'custom' && (
        <Form key={`${f.from} ${f.to}`} action="/accounts" scroll={false} className="mb-4">
          <input type="hidden" name="range" value="custom" />{Object.entries(chart(m.preset)).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}<DateRange from={f.from} to={f.to} max={day} />
        </Form>
      )}
      <AccountsDashboard data={data} months={{ ...m, href: (p) => address({ ...dates(f.preset), ...chart(p) }), keep: dates(f.preset) }} staffLink={(id) => `/reports/staff/${id}?${filterQuery(f)}`} listLink={`/reports?${filterQuery(f)}`} />
    </>
  );
}
