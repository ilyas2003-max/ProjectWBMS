import { asc, eq, and } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { departments, staff } from '../db/schema.ts';
import { seesEveryone, seesMoney, type Viewer } from '../lib/roles.ts';
import { SLOTS, type ReportStatus } from '../lib/rules.ts';
import { formatDay, formatTime, localTime } from '../lib/time.ts';
import { ADVANCE_KIND_NAME, ADVANCE_STATUS_NAME, CATEGORY_NAME, EXPENSE_TYPE_NAME, PRIORITY_NAME, TASK_STATUS_NAME } from '../lib/work.ts';
import { listClients, type Client } from './clients.ts';
import type { RecordKind } from './delete.ts';
import { listAdvances, listExpenses, type Range } from './money.ts';
import { departmentHeads, headNames } from './people.ts';
import { loadDays, staffScope } from './reports.ts';
import { isFor, notesBetween, tasksBetween, tasksOf, type TaskView } from './tasks.ts';

export const REPORT_TABS = ['overview', 'reports', 'expenses', 'clients', 'tasks', 'communication'] as const;
export type ReportTab = (typeof REPORT_TABS)[number];
export const TAB_NAME: Record<ReportTab, string> = {
  overview: 'Overview', reports: 'Daily Reports', expenses: 'Expenses', clients: 'Clients', tasks: 'Tasks', communication: 'Communication',
};

export type Cell = string | number;
/** One table, used by the screen, the Excel file and the print page. Money columns hold rupees. */
export type Table = {
  name: string; columns: { name: string; money?: boolean }[];
  rows: { cells: Cell[]; day?: { staffId: string; day: string }; alert?: boolean; /** What the CEO deletes with this row. */ record?: { kind: RecordKind; id: string; name: string } }[];
  /** On screen and in print the rows sit under a heading for each value of the first column, which is left out of the rows. Excel keeps the column. */
  group?: boolean;
};

export const peopleInScope = (db: Db, viewer: Viewer) =>
  db.select({ id: staff.id, name: staff.name, departmentId: staff.departmentId }).from(staff)
    .where(and(staffScope(viewer), eq(staff.active, true))).orderBy(asc(staff.name));

const REPORT_WORD: Record<ReportStatus, string> = { on_time: 'On time', late: 'Late', missed: 'Missed', waiting: 'Waiting' };
const cols = (...names: string[]) => names.map((name) => (name.endsWith('₹') ? { name, money: true } : { name }));
const sum = <T>(list: T[], f: (x: T) => number) => list.reduce((n, x) => n + f(x), 0);

/** Everything one person did on one day. */
export async function loadPersonDay(db: Db, viewer: Viewer, person: { id: string; departmentId: string | null }, day: string) {
  const [tasks, expenses] = await Promise.all([
    tasksBetween(db, viewer, day, day), listExpenses(db, viewer, { from: day, to: day, staffId: person.id }),
  ]);
  return { tasks: tasksOf(person, tasks), expenses };
}

/** Everything the report tabs are made of, read once and already limited to what the viewer may see. */
export async function loadReport(db: Db, viewer: Viewer, q: Range, now: Date) {
  const [days, allTasks, expenses, advances, everyone, allNotes, heads] = await Promise.all([
    loadDays(db, viewer, q, now), tasksBetween(db, viewer, q.from, q.to), listExpenses(db, viewer, q), listAdvances(db, viewer, q),
    db.select({ id: staff.id, name: staff.name, active: staff.active, departmentId: staff.departmentId, department: departments.name }).from(staff)
      .leftJoin(departments, eq(departments.id, staff.departmentId)).where(staffScope(viewer)).orderBy(asc(staff.name)),
    notesBetween(db, viewer, q.from, q.to), departmentHeads(db),
  ]);
  const people = everyone.filter((p) => (!q.staffId || p.id === q.staffId) && (!q.departmentId || p.departmentId === q.departmentId));
  const narrowed = Boolean(q.staffId || q.departmentId);
  // For one person their own status counts, otherwise that of the task as a whole.
  const tasks = q.staffId ? people.flatMap((p) => tasksOf(p, allTasks))
    : !narrowed && seesEveryone(viewer.role) ? allTasks : allTasks.filter((t) => people.some((p) => isFor(p, t)));
  const inScope = new Set(people.map((p) => p.id));
  return {
    days, tasks, expenses, advances, people, heads, /** Without it `expenses` and `advances` hold only the viewer's own, so totals of them are left out. */ showMoney: seesMoney(viewer.role),
    notes: allNotes.filter((n) => inScope.has(n.authorId)),
  };
}
export type ReportData = Awaited<ReturnType<typeof loadReport>>;

const approved = (list: ReportData['advances']) => list.filter((a) => a.status === 'approved');
/** Reports, tasks and money of some days, counted. */
function count(d: Pick<ReportData, 'days' | 'tasks' | 'expenses' | 'advances'>) {
  const reports = d.days.flatMap((x) => x.reports);
  const sent = (s: ReportStatus) => reports.filter((r) => r.status === s).length;
  return {
    onTime: sent('on_time'), late: sent('late'), missed: sent('missed'),
    done: d.tasks.filter((t) => t.status === 'completed').length, tasks: d.tasks.length,
    spent: sum(d.expenses, (e) => e.amountPaise), noBill: d.expenses.filter((e) => !e.bill).length,
    advance: sum(approved(d.advances), (a) => a.amountPaise),
  };
}

/** The Overview tab: totals, and one line per person. `idle` people have nothing at all in these dates. */
export function overview(d: ReportData) {
  const seen = new Set([...d.days.map((x) => x.staff.id), ...d.expenses.map((e) => e.staffId), ...d.advances.map((a) => a.staffId)]);
  const rows = d.people.map((p) => ({
    ...p, idle: !seen.has(p.id) && !(p.active && d.tasks.some((t) => isFor(p, t))),
    ...count({
      days: d.days.filter((x) => x.staff.id === p.id), tasks: tasksOf(p, d.tasks),
      expenses: d.expenses.filter((e) => e.staffId === p.id), advances: d.advances.filter((a) => a.staffId === p.id),
    }),
  }));
  return { totals: count(d), rows };
}

export const buildTables = async (db: Db, viewer: Viewer, tab: ReportTab, q: Range, now: Date) =>
  tablesFor(...await Promise.all([loadReport(db, viewer, q, now), tab, clientsFor(db, tab)]));

/** The Clients tab shows every client, also without any work in these dates. */
export const clientsFor = async (db: Db, ...tabs: ReportTab[]): Promise<Client[]> => (tabs.includes('clients') ? listClients(db) : []);

/** clients: from clientsFor. */
export function tablesFor(data: ReportData, tab: ReportTab, clients: Client[]): Table[] {
  const { days, tasks, expenses, advances, showMoney } = data;
  const done = (list: TaskView[]) => `${list.filter((t) => t.status === 'completed').length} of ${list.length}`;
  const spent = (list: typeof expenses) => sum(list, (e) => e.amountPaise) / 100;

  const taskStatus = (t: TaskView) => {
    const all = t.people.filter((p) => p.active);
    return `${TASK_STATUS_NAME[t.status]}${all.length > 1 ? ` · ${all.filter((p) => p.status === 'completed').length} of ${all.length} done` : ''}`;
  };

  switch (tab) {
    case 'overview':
      return [{
        name: 'Overview',
        columns: cols('Staff', 'Department', 'Head of Department', 'On time', 'Late', 'Missed', 'Tasks done', ...(showMoney ? ['Expense ₹', 'No bill', 'Advance ₹'] : [])),
        rows: overview(data).rows.filter((p) => !p.idle).map((p) => ({
          cells: [
            p.name, p.department ?? '', headNames(data.heads, p.departmentId), p.onTime, p.late, p.missed, `${p.done} of ${p.tasks}`,
            ...(showMoney ? [p.spent / 100, p.noBill, p.advance / 100] : []),
          ],
        })),
      }];
    case 'reports':
      return [{
        name: 'Daily Reports', group: true, columns: cols('Date', 'Staff', 'Morning', 'Afternoon', 'Closing', 'Tasks done', ...(showMoney ? ['Expense ₹'] : [])),
        rows: days.map((d) => ({
          day: { staffId: d.staff.id, day: d.day }, alert: d.reports.some((r) => r.flag),
          cells: [
            formatDay(d.day), d.staff.name,
            ...SLOTS.map((s) => {
              const r = d.reports.find((x) => x.slot === s)!;
              return `${REPORT_WORD[r.status]}${r.submittedAt ? ` ${formatTime(r.submittedAt)}` : ''}${r.flag ? ' · Different location' : ''}`;
            }),
            done(tasksOf(d.staff, tasks.filter((t) => t.day === d.day))),
            ...(showMoney ? [spent(expenses.filter((e) => e.staffId === d.staff.id && e.day === d.day))] : []),
          ],
        })),
      }];
    case 'tasks':
      return [{
        name: 'Tasks', columns: cols('Date', 'Task', 'Assigned to', 'Assigned by', 'Priority', 'Status', 'Due', 'Clients'),
        rows: tasks.map((t) => ({
          alert: t.status === 'blocked', record: { kind: 'task', id: t.id, name: t.title },
          cells: [formatDay(t.day), t.title, t.target, t.createdBy, PRIORITY_NAME[t.priority], taskStatus(t), t.dueDay ? formatDay(t.dueDay) : '', t.clients.join(', ')],
        })),
      }];
    case 'expenses':
      if (!showMoney) return [];
      return [{
        name: 'Expenses', columns: cols('Date', 'Staff', 'For', 'Type', 'Details', 'Amount ₹', 'Bill'),
        rows: expenses.map((e) => ({
          day: { staffId: e.staffId, day: e.day }, alert: !e.bill, record: { kind: 'expense', id: e.id, name: e.details },
          cells: [formatDay(e.day), e.staff, e.client ? `Client: ${e.client}` : CATEGORY_NAME[e.category], EXPENSE_TYPE_NAME[e.type], e.details, e.amountPaise / 100, e.bill ? 'Yes' : 'Missing'],
        })),
      }, {
        name: 'Advances', columns: cols('Date', 'Staff', 'Kind', 'Purpose', 'Amount ₹', 'Status', 'Decided by'),
        rows: advances.map((a) => ({
          record: { kind: 'advance', id: a.id, name: a.reason },
          cells: [formatDay(a.day), a.staff, ADVANCE_KIND_NAME[a.kind], a.reason, a.amountPaise / 100, ADVANCE_STATUS_NAME[a.status], a.decidedByName ?? ''],
        })),
      }];
    case 'communication':
      return [{
        name: 'Communication', columns: cols('Date', 'Time', 'From', 'Task', 'Message', 'Read by'),
        rows: data.notes
          .sort((a, b) => b.at.getTime() - a.at.getTime())
          .map((n) => ({ record: { kind: 'note', id: n.id, name: n.text }, cells: [formatDay(localTime(n.at).day), formatTime(n.at), n.author, n.task, n.text, n.private ? 'Chosen people' : 'Everyone on the task'] })),
      }];
    case 'clients': {
      const rows = new Map(clients.map((c) => [c.name, { id: c.id, reports: 0, done: 0, tasks: 0, paise: 0 }]));
      for (const name of days.flatMap((d) => d.reports).flatMap((r) => r.clients)) { const c = rows.get(name); if (c) c.reports++; }
      for (const t of tasks) for (const name of t.clients) { const c = rows.get(name); if (c) { c.tasks++; if (t.status === 'completed') c.done++; } }
      if (showMoney) for (const e of expenses) { const c = rows.get(e.client ?? ''); if (c) c.paise += e.amountPaise; }
      return [{
        name: 'Clients', columns: cols('Client', 'Reports', 'Tasks done', ...(showMoney ? ['Expense ₹'] : [])),
        rows: [...rows].sort(([a], [b]) => a.localeCompare(b)).map(([name, c]) => ({
          record: { kind: 'client', id: c.id, name }, cells: [name, c.reports, `${c.done} of ${c.tasks}`, ...(showMoney ? [c.paise / 100] : [])],
        })),
      }];
    }
  }
}
