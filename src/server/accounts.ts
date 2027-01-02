import { and, asc, eq, gte, lte, sql } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { advances, departments, expenses, staff } from '../db/schema.ts';
import type { Viewer } from '../lib/roles.ts';
import { ADVANCE_KIND_NAME, CATEGORY_NAME, EXPENSE_TYPE_NAME } from '../lib/work.ts';
import { listAdvances, listExpenses, type Range } from './money.ts';
import { staffScope } from './reports.ts';
import { shares } from './spending.ts';

export const MONTH_PRESETS = { 3: '3 months', 6: '6 months', 12: '12 months', custom: 'Custom' } as const;
export type MonthPreset = keyof typeof MONTH_PRESETS;
/** How far back the months go, this one included. */
const MAX_MONTHS = 24;
/** The last n months up to that day, oldest first: 2026-12. */
const lastMonths = (today: string, n: number) => {
  const [y, m] = today.split('-').map(Number);
  return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - n + i, 1)).toISOString().slice(0, 7));
};

/** The filter of the month chart in the address: months=3, 6, 12 or custom with mfrom and mto. Anything wrong falls back to six months. */
export function readMonths(q: Record<string, string | string[] | undefined>, today: string) {
  const all = lastMonths(today, MAX_MONTHS);
  const preset = (Object.keys(MONTH_PRESETS).find((k) => k === q.months) ?? '6') as `${MonthPreset}`;
  if (preset !== 'custom') return { preset, all, list: all.slice(-Number(preset)) };
  const at = (v: unknown, other: number) => { const i = all.findIndex((m) => m === v); return i < 0 ? other : i; };
  const [a, b] = [at(q.mfrom, MAX_MONTHS - 6), at(q.mto, MAX_MONTHS - 1)].sort((x, y) => x - y);
  return { preset, all, list: all.slice(a, b + 1) };
}
export type MonthFilter = ReturnType<typeof readMonths>;

const LATEST = 10;
const sum = (list: { amountPaise: number }[]) => list.reduce((n, x) => n + x.amountPaise, 0);
type PersonAccount = { id: string; name: string; department: string | null; advance: number; spent: number; noBill: number; balance: number };
export type Entry = { id: string; kind: 'advance' | 'expense'; day: string; staffId: string; staff: string; text: string; what: string; paise: number };

/** The chosen months: approved advances by the day they were asked for, and expenses. */
async function months(db: Db, viewer: Viewer, list: string[]) {
  const perMonth = async (t: typeof expenses | typeof advances, only?: ReturnType<typeof eq>) => {
    const month = sql<string>`substr(${t.day}, 1, 7)`;
    const rows = await db.select({ month, paise: sql<string>`sum(${t.amountPaise})` }).from(t).innerJoin(staff, eq(staff.id, t.staffId))
      .where(and(staffScope(viewer), gte(t.day, `${list[0]}-01`), lte(t.day, `${list[list.length - 1]}-31`), only)).groupBy(sql`1`);
    return new Map(rows.map((r) => [r.month, Number(r.paise)]));
  };
  const [given, spent] = await Promise.all([perMonth(advances, eq(advances.status, 'approved')), perMonth(expenses)]);
  return list.map((month) => ({ month, advance: given.get(month) ?? 0, spent: spent.get(month) ?? 0 }));
}

/** The accounts page of Finance and the CEO: advances given against money spent. Balance is what is left of the advances of these days. */
export async function accounts(db: Db, viewer: Viewer, q: Range, monthList: string[]) {
  const [spent, asked, people, perMonth] = await Promise.all([
    listExpenses(db, viewer, q), listAdvances(db, viewer, q),
    db.select({ id: staff.id, name: staff.name, department: departments.name }).from(staff).leftJoin(departments, eq(departments.id, staff.departmentId))
      .where(staffScope(viewer)).orderBy(asc(staff.name)),
    months(db, viewer, monthList),
  ]);
  const given = asked.filter((a) => a.status === 'approved');
  const noBill = spent.filter((e) => !e.bill);
  const departmentOf = new Map(people.map((p) => [p.id, p.department ?? 'No department']));
  const byDepartment = (x: { staffId: string }) => { const name = departmentOf.get(x.staffId) ?? 'No department'; return { id: name, name }; };
  const rows = people.map((p): PersonAccount => {
    const mine = { advance: sum(given.filter((a) => a.staffId === p.id)), spent: sum(spent.filter((e) => e.staffId === p.id)) };
    return { ...p, ...mine, noBill: noBill.filter((e) => e.staffId === p.id).length, balance: mine.advance - mine.spent };
  }).filter((p) => p.advance || p.spent);
  const entries = [
    ...given.map((a) => ({ at: a.createdAt, id: a.id, kind: 'advance' as const, day: a.day, staffId: a.staffId, staff: a.staff, text: a.reason, what: ADVANCE_KIND_NAME[a.kind], paise: a.amountPaise })),
    ...spent.map((e) => ({ at: e.createdAt, id: e.id, kind: 'expense' as const, day: e.day, staffId: e.staffId, staff: e.staff, text: e.details, what: `${EXPENSE_TYPE_NAME[e.type]}, ${e.client ?? CATEGORY_NAME[e.category]}`, paise: e.amountPaise })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, LATEST).map(({ at: _, ...e }): Entry => e);
  return {
    advance: sum(given), salary: sum(given.filter((a) => a.kind === 'salary')), other: sum(given.filter((a) => a.kind !== 'salary')),
    spent: sum(spent), count: spent.length, balance: sum(given) - sum(spent), noBill: noBill.length, noBillPaise: sum(noBill),
    people: rows, months: perMonth, entries,
    departments: shares(spent, byDepartment),
    categories: shares(spent, (e) => ({ id: e.category, name: CATEGORY_NAME[e.category] })),
  };
}
export type Accounts = Awaited<ReturnType<typeof accounts>>;
