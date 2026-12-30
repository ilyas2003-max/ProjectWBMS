import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AutoForm } from '@/components/auto-form.tsx';
import { DateChips } from '@/components/date-chips.tsx';
import { DateRange } from '@/components/date-range.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { RefreshEvery } from '@/components/heartbeat.tsx';
import { OnlineDot } from '@/components/online-dot.tsx';
import { getDb } from '@/db/index.ts';
import { ROLE_NAME, seesLogins } from '@/lib/roles.ts';
import { formatDay, formatTime, localTime } from '@/lib/time.ts';
import { loadLogins, MAX_EVENTS, onlineNow } from '@/server/activity.ts';
import { filterQuery, formatRange, readFilter } from '@/server/filter.ts';
import { byDepartment } from '@/server/people.ts';
import { loginOff, requireViewer } from '@/server/session.ts';

export const metadata: Metadata = { title: 'Login activity' };
const KIND = {
  login: ['Logged in', 'bg-green-100 text-green-800'], logout: ['Logged out', 'bg-gray-100 text-gray-700'],
  wrong_pin: ['Wrong PIN', 'bg-amber-100 text-amber-800'], locked: ['Wrong PIN, locked', 'bg-red-100 text-red-800'],
} as const;
const when = (d: Date) => `${formatDay(localTime(d).day)}, ${formatTime(d)}`;

export default async function LoginActivityPage({ searchParams }: PageProps<'/staff/activity'>) {
  const viewer = await requireViewer();
  if (!seesLogins(viewer.role)) notFound();
  const q = await searchParams;
  const now = new Date();
  const f = readFilter({ ...q, range: q.range ?? 'week' }, localTime(now).day);
  const db = await getDb();
  const [{ people, events }, seen] = await Promise.all([loadLogins(db, viewer, f), onlineNow(db, viewer, now)]);
  const online = seen ?? new Set<string>();
  const active = people.filter((p) => p.active);
  const link = (change: Record<string, string>) => `/staff/activity?${filterQuery(f, change)}`;
  return (
    <>
      <RefreshEvery seconds={30} />
      <PageTitle title="Login Activity"><p className="text-sm text-gray-600">{formatRange(f)}</p></PageTitle>
      {loginOff() && <p className="mb-3 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">The login page is switched off on this computer (DWMS_SKIP_LOGIN), so logins are not recorded. Choosing a person under &quot;View as&quot; shows them as online, but is not a login.</p>}
      <div className="grid items-start gap-6 md:grid-cols-2">
      <section className="min-w-0">
      <h2 className="section-title mb-2">Who is online <span className="font-normal text-gray-500">({online.size} of {active.length})</span></h2>
      <div className="card overflow-hidden">
        {byDepartment(active).map((g) => (
          <section key={g.id} className="border-b border-gray-200 last:border-b-0">
            <h3 className="border-b border-gray-200 bg-gray-50 px-3 py-2 text-xs font-semibold text-gray-600">{g.name}</h3>
            <ul className="divide-y divide-gray-200">
              {g.people.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <span className="min-w-0 break-words"><span className="font-semibold">{p.name}</span> <span className="text-xs text-gray-600">{ROLE_NAME[p.role]}</span>
                    <span className="block text-xs text-gray-600">{p.lastLogin ? `Last login ${when(p.lastLogin)}` : 'No login recorded'}</span></span>
                  <span className="shrink-0 text-right"><OnlineDot online={online.has(p.id)} />
                    {!online.has(p.id) && p.lastSeenAt && <span className="block text-[11px] text-gray-500">Last seen {when(p.lastSeenAt)}</span>}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      </section>
      <section className="min-w-0">
      <DateChips half on={f.preset} href={(p) => link({ range: p, ...(p === 'custom' ? { from: f.from, to: f.to } : {}) })} />
      <AutoForm key={filterQuery(f)} action="/staff/activity" className="mb-4 space-y-2">
        <input type="hidden" name="range" value={f.preset} />
        <select aria-label="Staff" className="input" name="staff" defaultValue={f.staffId ?? ''}><option value="">All staff</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        {f.preset === 'custom' && <DateRange half from={f.from} to={f.to} max={localTime(now).day} />}
      </AutoForm>
      <h2 className="section-title mb-2">Activity <span className="font-normal text-gray-500">({events.length === MAX_EVENTS ? `latest ${MAX_EVENTS}` : events.length})</span></h2>
      {!events.length && <p className="text-sm text-gray-600">No logins in these dates.</p>}
      <ul className="card divide-y divide-gray-200 empty:hidden">
        {events.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <span className="min-w-0"><span className="block text-sm font-semibold break-words">{e.name}</span><span className="block text-xs text-gray-600">{when(e.at)} · {e.device}</span></span>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${KIND[e.kind][1]}`}>{KIND[e.kind][0]}</span>
          </li>
        ))}
      </ul>
      </section>
      </div>
    </>
  );
}
