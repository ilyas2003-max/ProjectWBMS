import { daysBetween } from '../lib/time.ts';
import { CATEGORIES, CATEGORY_NAME, EXPENSE_TYPE_NAME, EXPENSE_TYPES } from '../lib/work.ts';
import type { AdvanceView, ExpenseView } from './money.ts';

export type Share = { id: string; name: string; paise: number; count: number };
const sum = (list: { amountPaise: number }[]) => list.reduce((n, x) => n + x.amountPaise, 0);

/** The groups with any spending, largest first. */
export function shares<T extends { amountPaise: number }>(list: T[], groupOf: (e: T) => { id: string; name: string } | null): Share[] {
  const out = new Map<string, Share>();
  for (const e of list) {
    const g = groupOf(e);
    if (!g) continue;
    const s = out.get(g.id) ?? { ...g, paise: 0, count: 0 };
    out.set(g.id, { ...s, paise: s.paise + e.amountPaise, count: s.count + 1 });
  }
  return [...out.values()].sort((a, b) => b.paise - a.paise || a.name.localeCompare(b.name));
}

/** The expense dashboard of the CEO and Admin: the expenses and advances of some days, counted in every way it shows. */
export function spending(expenses: ExpenseView[], advances: AdvanceView[], from: string, to: string) {
  const perDay = new Map<string, { paise: number; count: number }>();
  for (const e of expenses) {
    const d = perDay.get(e.day) ?? { paise: 0, count: 0 };
    perDay.set(e.day, { paise: d.paise + e.amountPaise, count: d.count + 1 });
  }
  const withStatus = (s: AdvanceView['status']) => advances.filter((a) => a.status === s);
  const noBill = expenses.filter((e) => !e.bill);
  return {
    total: sum(expenses), count: expenses.length, noBill: noBill.length, noBillPaise: sum(noBill),
    advances: { pending: withStatus('pending'), approved: withStatus('approved'), rejected: withStatus('rejected') },
    approved: sum(withStatus('approved')), waiting: withStatus('pending').length, waitingPaise: sum(withStatus('pending')),
    days: daysBetween(from, to).reverse().map((day) => ({ day, ...(perDay.get(day) ?? { paise: 0, count: 0 }) })),
    categories: shares(expenses, (e) => ({ id: e.category, name: CATEGORY_NAME[CATEGORIES.find((c) => c === e.category)!] })),
    types: shares(expenses, (e) => ({ id: e.type, name: EXPENSE_TYPE_NAME[EXPENSE_TYPES.find((t) => t === e.type)!] })),
    staff: shares(expenses, (e) => ({ id: e.staffId, name: e.staff })),
    clients: shares(expenses, (e) => (e.clientId && e.client ? { id: e.clientId, name: e.client } : null)),
  };
}
export type Spending = ReturnType<typeof spending>;
