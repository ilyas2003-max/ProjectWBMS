import { z } from 'zod';
import type { Db } from '../db/client.ts';
import type { Viewer } from '../lib/roles.ts';
import { addDays, formatDay, isDay } from '../lib/time.ts';
import { listDepartments } from './people.ts';
import { peopleInScope, REPORT_TABS, type ReportTab } from './summary.ts';

export const PRESETS = { today: 'Today', yesterday: 'Yesterday', week: 'This Week', month: 'This Month', last_month: 'Last Month', custom: 'Custom' } as const;
export type Preset = keyof typeof PRESETS;
export const MAX_DAYS = 92;
/** The Monday of that week. */
const weekStart = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
type Query = Record<string, string | string[] | undefined>;

/** Reads the filter in the address. Anything wrong falls back to this month; longer than 92 days is cut. */
export function readFilter(q: Query, today: string) {
  const preset: Preset = typeof q.range === 'string' && Object.hasOwn(PRESETS, q.range) ? q.range as Preset : 'month';
  const month = `${today.slice(0, 7)}-01`;
  const lastMonthEnd = addDays(month, -1);
  let [from, to] = {
    today: [today, today], yesterday: [addDays(today, -1), addDays(today, -1)], week: [weekStart(today), today],
    month: [month, today], last_month: [`${lastMonthEnd.slice(0, 7)}-01`, lastMonthEnd],
    custom: [isDay(q.from) ? q.from : month, isDay(q.to) ? q.to : today],
  }[preset];
  if (to > today) to = today;
  if (from > to) from = to;
  const oldest = addDays(to, 1 - MAX_DAYS);
  const cut = from < oldest;
  if (cut) from = oldest;
  const tab: ReportTab = REPORT_TABS.find((t) => t === q.tab) ?? 'overview';
  return { tab, preset, from, to, cut, departmentId: z.uuid().safeParse(q.dept).data, staffId: z.uuid().safeParse(q.staff).data };
}
export type Filter = ReturnType<typeof readFilter>;

/** The dates of one list (components/list-dates.tsx). null: none chosen, so the list shows what it shows by itself. */
export function readListDates(q: Query, name: string, today: string) {
  const range = q[name];
  if (typeof range !== 'string' || !Object.hasOwn(PRESETS, range)) return null;
  const { preset, from, to, cut } = readFilter({ range, from: q[`${name}_from`], to: q[`${name}_to`] }, today);
  return { preset, from, to, cut };
}
export type ListFilter = NonNullable<ReturnType<typeof readListDates>>;
/** The dates of these lists as they stand in the address, for a link that changes something else. */
export const keepListDates = (q: Query, names: string[]): Record<string, string> => Object.fromEntries(
  names.flatMap((n) => [n, `${n}_from`, `${n}_to`]).flatMap((k) => (typeof q[k] === 'string' ? [[k, q[k]]] : [])),
);

export const filterQuery = (f: Filter, change: Record<string, string> = {}) => new URLSearchParams({
  tab: f.tab, range: f.preset, ...(f.preset === 'custom' ? { from: f.from, to: f.to } : {}),
  ...(f.departmentId ? { dept: f.departmentId } : {}), ...(f.staffId ? { staff: f.staffId } : {}), ...change,
}).toString();

/** "28 – 30 Dec 2026", "1 Nov – 30 Dec 2026", "30 Dec 2026 – 2 Jan 2027" */
export function formatRange({ from, to }: { from: string; to: string }) {
  if (from === to) return formatDay(from);
  const [day, month, year] = formatDay(from).split(' ');
  const same = from.slice(0, 7) === to.slice(0, 7) ? day : from.slice(0, 4) === to.slice(0, 4) ? `${day} ${month}` : `${day} ${month} ${year}`;
  return `${same} – ${formatDay(to)}`;
}

/** "1 – 30 Dec 2026 · Sales" */
export async function describeFilter(db: Db, viewer: Viewer, f: Filter): Promise<string> {
  const [depts, people] = await Promise.all([listDepartments(db), peopleInScope(db, viewer)]);
  return [formatRange(f), depts.find((d) => d.id === f.departmentId)?.name, people.find((p) => p.id === f.staffId)?.name].filter(Boolean).join(' · ');
}
