import { and, asc, desc, eq, gte, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { oneOf, together, type Db } from '../db/client.ts';
import { dailyReports, departments, staff, taskEvents, taskNotes, taskProgress, tasks } from '../db/schema.ts';
import { canRecordVoice, deletesAnything, deletesOwn, isTop, seesEveryone, type Role, type Viewer } from '../lib/roles.ts';
import { addDays, fromLocalInput, localTime } from '../lib/time.ts';
import { found as matches } from '../lib/search.ts';
import { TASK_STATUS_NAME, type FileRef, type Priority, type TaskStatus } from '../lib/work.ts';
import { clientNames, NO_CLIENTS, resolveClients, type ClientChoice } from './clients.ts';
import { removeTask } from './delete.ts';
import { attach, checkFiles, filesOf } from './files.ts';
import type { Fail } from './reports.ts';

type Row = typeof tasks.$inferSelect;
export type Target = { kind: 'person' | 'department'; id: string } | { kind: 'everyone' };
export type TaskInput = {
  title: string; details?: string; priority: Priority; targets: Target[]; dueDay?: string | null; remindAt?: Date | null;
  clients?: ClientChoice; fileIds?: string[]; voiceId?: string | null;
};
export type Note = { id: string; text: string; author: string; at: Date; private: boolean; files: FileRef[] };
export type Progress = { id: string; name: string; active: boolean; status: TaskStatus; completedDay: string | null };
export type TaskView = Pick<Row, 'id' | 'title' | 'details' | 'priority' | 'status' | 'day' | 'dueDay' | 'remindAt' | 'createdAt' | 'completedDay' | 'assigneeIds' | 'departmentIds' | 'everyone' | 'clientIds'> & {
  /** Everyone it is for, each with their own status. `status` and `completedDay` above are for the task as a whole. */
  people: Progress[];
  createdBy: string; creatorRole: Role; target: string; clients: string[]; files: FileRef[]; voice: FileRef[]; notes: Note[];
  mayUpdate: boolean; mayDelete: boolean;
};

/** The tasks of one person, with that person's own status. */
export const tasksOf = (p: { id: string; departmentId: string | null }, list: TaskView[]): TaskView[] => list.filter((t) => isFor(p, t)).map((t) => {
  const own = t.people.find((x) => x.id === p.id);
  return own ? { ...t, status: own.status, completedDay: own.completedDay } : t;
});

/** The names of those who have completed it. */
export const completedBy = (people: Progress[]) => people.filter((p) => p.status === 'completed').map((p) => p.name);

/** Completed once all have completed it. People who were switched off are not waited for. */
function overall(people: Progress[], t: Pick<Row, 'status' | 'completedDay'>): Pick<Row, 'status' | 'completedDay'> {
  const list = people.filter((p) => p.active);
  if (!list.length) return { status: t.status, completedDay: t.completedDay };
  const has = (s: TaskStatus) => list.some((p) => p.status === s);
  if (list.every((p) => p.status === 'completed')) return { status: 'completed', completedDay: list.map((p) => p.completedDay).sort().at(-1) ?? null };
  return { status: has('in_progress') || has('completed') ? 'in_progress' : has('blocked') ? 'blocked' : 'pending', completedDay: null };
}

/** The task is this person's work. */
export const isFor = (p: { id: string; departmentId: string | null }, t: Pick<Row, 'everyone' | 'assigneeIds' | 'departmentIds'>) =>
  t.everyone || t.assigneeIds.includes(p.id) || (p.departmentId !== null && t.departmentIds.includes(p.departmentId));
export const listHas = (list: typeof tasks.assigneeIds | typeof taskNotes.visibleTo | typeof tasks.clientIds | typeof dailyReports.clientIds, id: string) => sql`${list} @> ${JSON.stringify([id])}::text::jsonb`;
const forMe = (v: Viewer) => or(
  eq(tasks.everyone, true), listHas(tasks.assigneeIds, v.id), v.departmentId ? listHas(tasks.departmentIds, v.departmentId) : undefined,
);

function visible(v: Viewer): SQL | undefined {
  if (seesEveryone(v.role)) return undefined;
  const team = v.role === 'manager' && v.departmentId
    ? sql`exists (select 1 from jsonb_array_elements_text(${tasks.assigneeIds}) as j(value) join ${staff} on ${staff.id} = j.value where ${staff.departmentId} = ${v.departmentId})` : undefined;
  return or(forMe(v), eq(tasks.createdBy, v.id), team);
}
const mayDelete = (v: Viewer, t: Row) => deletesAnything(v.role) || (t.createdBy === v.id && deletesOwn(v.role));
const mayUpdate = (v: Viewer, t: Row) => isFor(v, t) || t.createdBy === v.id || isTop(v.role);
export const noteIsVisible = (v: Viewer, n: { authorId: string; visibleTo: string[] | null }) =>
  n.visibleTo === null || n.authorId === v.id || n.visibleTo.includes(v.id);

export async function findTask(db: Db, viewer: Viewer, id: string): Promise<Row | null> {
  const [t] = await db.select().from(tasks).where(and(eq(tasks.id, id), visible(viewer)));
  return t ?? null;
}

export async function createTask(db: Db, viewer: Viewer, input: TaskInput, now: Date): Promise<{ ok: true; id: string } | Fail> {
  const everyone = input.targets.some((t) => t.kind === 'everyone');
  const idsOf = (kind: Target['kind']) => [...new Set(input.targets.flatMap((t) => (t.kind === kind && 'id' in t ? [t.id] : [])))];
  const people = everyone ? [] : idsOf('person');
  const depts = everyone ? [] : idsOf('department');
  if (!everyone && !people.length && !depts.length) return { ok: false, error: 'Choose who should do this task.' };
  for (const [from, list] of [[staff, people], [departments, depts]] as const) {
    if (!list.length) continue;
    const found = await db.select({ id: from.id }).from(from).where(and(oneOf(from.id, list), eq(from.active, true)));
    if (found.length !== list.length) return { ok: false, error: 'Choose who should do this task.' };
  }
  const { day } = localTime(now);
  if (input.dueDay && input.dueDay < day) return { ok: false, error: 'The due date is in the past.' };
  if (input.remindAt && input.remindAt <= now) return { ok: false, error: 'The reminder time is in the past.' };
  if (input.voiceId && !canRecordVoice(viewer.role)) return { ok: false, error: 'Only the CEO can add a voice note.' };
  const fileIds = input.fileIds ?? [];
  const voiceIds = input.voiceId ? [input.voiceId] : [];
  const bad = await checkFiles(db, viewer, fileIds) ?? await checkFiles(db, viewer, voiceIds, /^audio\//);
  if (bad) return bad;
  const clientIds = await resolveClients(db, input.clients ?? NO_CLIENTS);
  if (!Array.isArray(clientIds)) return clientIds;
  const id = crypto.randomUUID();
  await together(db, [
    db.insert(tasks).values({
      id, title: input.title, details: input.details ?? '', priority: input.priority, day, dueDay: input.dueDay, remindAt: input.remindAt,
      assigneeIds: people, departmentIds: depts, everyone, clientIds, createdBy: viewer.id, createdAt: now,
    }),
    ...attach(db, viewer, fileIds, 'task', id), ...attach(db, viewer, voiceIds, 'voice', id),
  ]);
  return { ok: true, id };
}

const GONE: Fail = { ok: false, error: 'You cannot change this task.' };

/** Your own status. With `all`, or for a task that is not yours to do, the status of everyone: only for its creator and the top. */
export async function setTaskStatus(db: Db, viewer: Viewer, id: string, status: TaskStatus, now: Date, all = false): Promise<{ ok: true } | Fail> {
  const t = await findTask(db, viewer, id);
  if (!t || !mayUpdate(viewer, t)) return GONE;
  const value = { status, completedDay: status === 'completed' ? localTime(now).day : null };
  if (all || !isFor(viewer, t)) {
    if (t.createdBy !== viewer.id && !isTop(viewer.role)) return GONE;
    const people = (await view(db, viewer, eq(tasks.id, id)))[0]?.people ?? [];
    const changed = people.length ? people.some((p) => p.status !== status) : t.status !== status;
    await together(db, [
      db.update(tasks).set(value).where(eq(tasks.id, id)), db.delete(taskProgress).where(eq(taskProgress.taskId, id)),
      ...(changed ? [db.insert(taskEvents).values({ taskId: id, staffId: viewer.id, status, forAll: people.length > 1, at: now })] : []),
    ]);
    return { ok: true };
  }
  const [own] = await db.select({ status: taskProgress.status }).from(taskProgress).where(and(eq(taskProgress.taskId, id), eq(taskProgress.staffId, viewer.id)));
  if ((own ?? t).status !== status) await db.insert(taskEvents).values({ taskId: id, staffId: viewer.id, status, at: now });
  await db.insert(taskProgress).values({ taskId: id, staffId: viewer.id, ...value })
    .onConflictDoUpdate({ target: [taskProgress.taskId, taskProgress.staffId], set: value });
  // The last one: the task itself is completed too, so old tasks need not be read again. First everyone's own status is written down.
  const [v] = await view(db, viewer, eq(tasks.id, id));
  if (v?.status === 'completed' && t.status !== 'completed') {
    await together(db, [
      db.insert(taskProgress).values(v.people.map((p) => ({ taskId: id, staffId: p.id, status: p.status, completedDay: p.completedDay }))).onConflictDoNothing(),
      db.update(tasks).set({ status: 'completed', completedDay: v.completedDay }).where(eq(tasks.id, id)),
    ]);
  }
  return { ok: true };
}

export async function deleteTask(db: Db, viewer: Viewer, id: string): Promise<{ ok: true } | Fail> {
  const t = await findTask(db, viewer, id);
  if (!t || !mayDelete(viewer, t)) return GONE;
  await removeTask(db, id);
  return { ok: true };
}

export async function addNote(
  db: Db, viewer: Viewer, id: string, input: { text: string; visibleTo: string[] | null; fileIds?: string[] }, now: Date,
): Promise<{ ok: true } | Fail> {
  const t = await findTask(db, viewer, id);
  if (!t || !mayUpdate(viewer, t)) return GONE;
  const fileIds = input.fileIds ?? [];
  const bad = await checkFiles(db, viewer, fileIds);
  if (bad) return bad;
  const noteId = crypto.randomUUID();
  await together(db, [
    db.insert(taskNotes).values({ id: noteId, taskId: id, authorId: viewer.id, text: input.text, visibleTo: input.visibleTo, createdAt: now }),
    ...attach(db, viewer, fileIds, 'note', noteId),
  ]);
  return { ok: true };
}

type Member = { id: string; name: string; active: boolean; departmentId: string | null; createdAt: Date };
/** Everyone a task is for, each with their own status. Someone who joined after a task for everyone or their department is not waited for, unless they worked on it. */
const membersOf = (everyone: Member[], progress: (typeof taskProgress.$inferSelect)[]) => {
  const rowOf = new Map(progress.map((r) => [`${r.taskId} ${r.staffId}`, r]));
  return (t: Row): Progress[] => everyone.flatMap((p) => {
    const own = rowOf.get(`${t.id} ${p.id}`);
    if (!isFor(p, t) || (!own && !t.assigneeIds.includes(p.id) && p.createdAt > t.createdAt)) return [];
    const { status, completedDay } = own ?? t;
    return [{ id: p.id, name: p.name, active: p.active, status, completedDay }];
  });
};
const members = (db: Db) => db.select({ id: staff.id, name: staff.name, active: staff.active, departmentId: staff.departmentId, createdAt: staff.createdAt })
  .from(staff).orderBy(asc(staff.name));

const creator = alias(staff, 'creator');

async function view(db: Db, viewer: Viewer, where: SQL | undefined): Promise<TaskView[]> {
  const rows = await db.select({ t: tasks, createdBy: creator.name, creatorRole: creator.role })
    .from(tasks).innerJoin(creator, eq(creator.id, tasks.createdBy)).where(and(visible(viewer), where)).orderBy(desc(tasks.createdAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.t.id);
  const [names, taskFiles, voice, noteRows, staffRows, deptRows, progress] = await Promise.all([
    clientNames(db), filesOf(db, 'task', ids), filesOf(db, 'voice', ids),
    db.select({ n: taskNotes, author: staff.name }).from(taskNotes).innerJoin(staff, eq(staff.id, taskNotes.authorId))
      .where(oneOf(taskNotes.taskId, ids)).orderBy(asc(taskNotes.createdAt)),
    members(db),
    db.select({ id: departments.id, name: departments.name }).from(departments),
    db.select().from(taskProgress).where(oneOf(taskProgress.taskId, ids)),
  ]);
  const peopleOf = membersOf(staffRows, progress);
  const person = new Map(staffRows.map((p) => [p.id, p.name]));
  const dept = new Map(deptRows.map((d) => [d.id, `${d.name} department`]));
  const targetOf = (t: Row) => (t.everyone ? 'Everyone'
    : [...t.departmentIds.map((id) => dept.get(id)), ...t.assigneeIds.map((id) => person.get(id))].filter(Boolean).join(', '));
  const notes = noteRows.filter((r) => noteIsVisible(viewer, r.n));
  const noteFiles = await filesOf(db, 'note', notes.map((r) => r.n.id));
  return rows.map(({ t, createdBy, creatorRole }) => ({ t, createdBy, creatorRole, people: peopleOf(t) })).map(({ t, createdBy, creatorRole, people }) => ({
    ...t, ...overall(people, t), people, createdBy, creatorRole, target: targetOf(t),
    clients: names(t.clientIds), files: taskFiles.get(t.id) ?? [], voice: voice.get(t.id) ?? [],
    notes: notes.filter((r) => r.n.taskId === t.id).map(({ n, author }) => ({
      id: n.id, text: n.text, author, at: n.createdAt, private: n.visibleTo !== null, files: noteFiles.get(n.id) ?? [],
    })),
    mayUpdate: mayUpdate(viewer, t), mayDelete: mayDelete(viewer, t),
  }));
}

export type TaskTab = 'mine' | 'top' | 'given';
/** A reminder is shown from the start of its day until the task is completed. */
export const remindsToday = (t: Pick<Row, 'remindAt' | 'status'>, today: string) =>
  t.remindAt !== null && t.status !== 'completed' && localTime(t.remindAt).day <= today;

const current = (today: string) => or(
  eq(tasks.day, today), ne(tasks.status, 'completed'), eq(tasks.completedDay, today),
  sql`exists (select 1 from ${taskProgress} where ${taskProgress.taskId} = ${tasks.id} and (${taskProgress.status} <> 'completed' or ${taskProgress.completedDay} = ${today}))`,
);

export type Workload = {
  id: string; name: string; open: number; overdue: number; completedToday: number;
  /** The open ones and those completed today that this viewer may see, with this person's status. `hidden` counts the others. */
  tasks: { id: string; title: string; status: TaskStatus; dueDay: string | null; overdue: boolean; completedBy: string[] }[];
  hidden: number;
};
/** What every active person has to do now, shown when a task is assigned. Anyone may see how much it is, but titles only of tasks they may see anyway. */
export async function workloads(db: Db, viewer: Viewer, now: Date): Promise<Workload[]> {
  const today = localTime(now).day;
  const [rows, seen, staffRows] = await Promise.all([
    db.select().from(tasks).where(current(today)).orderBy(asc(tasks.createdAt)),
    db.select({ id: tasks.id }).from(tasks).where(and(current(today), visible(viewer))), members(db),
  ]);
  const progress = rows.length ? await db.select().from(taskProgress).where(oneOf(taskProgress.taskId, rows.map((t) => t.id))) : [];
  const shown = new Set(seen.map((t) => t.id));
  const peopleOf = membersOf(staffRows, progress);
  const out = new Map<string, Workload>(staffRows.filter((p) => p.active)
    .map((p) => [p.id, { id: p.id, name: p.name, open: 0, overdue: 0, completedToday: 0, tasks: [], hidden: 0 }]));
  for (const t of rows) {
    const people = peopleOf(t);
    for (const p of people) {
      const w = out.get(p.id);
      if (!w) continue;
      const done = p.status === 'completed';
      if (done && p.completedDay !== today) continue;
      const overdue = !done && t.dueDay !== null && t.dueDay < today;
      if (done) w.completedToday++; else w.open++;
      if (overdue) w.overdue++;
      if (shown.has(t.id)) w.tasks.push({ id: t.id, title: t.title, status: p.status, dueDay: t.dueDay, overdue, completedBy: completedBy(people) });
      else w.hidden++;
    }
  }
  for (const w of out.values()) w.tasks.sort((a, b) => Number(a.status === 'completed') - Number(b.status === 'completed'));
  return [...out.values()];
}

/** Today's tasks and older ones still open: for 'given' by the task as a whole, otherwise by your own status. Reminders first, then open before completed, then by priority. */
export async function listTasks(db: Db, viewer: Viewer, tab: TaskTab, now: Date): Promise<TaskView[]> {
  const today = localTime(now).day;
  const found = await view(db, viewer, and(
    tab === 'given' ? eq(tasks.createdBy, viewer.id) : forMe(viewer),
    tab === 'top' ? eq(creator.role, 'ceo') : undefined,
    current(today),
  ));
  const list = (tab === 'given' ? found : tasksOf(viewer, found)).filter((t) => t.day === today || t.status !== 'completed' || t.completedDay === today);
  const rank = (t: TaskView) =>
    (remindsToday(t, today) ? 0 : 10) + (t.status === 'completed' ? 5 : 0) + { high: 0, medium: 1, low: 2 }[t.priority];
  return list.sort((a, b) => rank(a) - rank(b));
}

const SEARCH_DAYS = 365;
/** Like listTasks, but also finds completed ones: those assigned on these days, or else in the last year. An empty search finds all. Newest first. */
export async function searchTasks(db: Db, viewer: Viewer, tab: TaskTab, search: string, now: Date, dates?: { from: string; to: string } | null): Promise<TaskView[]> {
  const list = await view(db, viewer, and(
    tab === 'given' ? eq(tasks.createdBy, viewer.id) : forMe(viewer), tab === 'top' ? eq(creator.role, 'ceo') : undefined,
    gte(tasks.day, dates?.from ?? addDays(localTime(now).day, -SEARCH_DAYS)), dates ? lte(tasks.day, dates.to) : undefined,
  ));
  return (tab === 'given' ? list : tasksOf(viewer, list))
    .filter((t) => matches(search, [t.title, t.details, t.createdBy, t.target, TASK_STATUS_NAME[t.status], ...t.clients, ...t.notes.map((n) => n.text)]));
}

export const tasksBetween = (db: Db, viewer: Viewer, from: string, to: string) =>
  view(db, viewer, and(gte(tasks.day, from), lte(tasks.day, to)));

/** Notes written on these days, on any task the viewer may see. */
export async function notesBetween(db: Db, viewer: Viewer, from: string, to: string) {
  const rows = await db.select({ n: taskNotes, author: staff.name, task: tasks.title }).from(taskNotes)
    .innerJoin(tasks, eq(tasks.id, taskNotes.taskId)).innerJoin(staff, eq(staff.id, taskNotes.authorId))
    .where(and(visible(viewer), gte(taskNotes.createdAt, fromLocalInput(`${from}T00:00`)), lt(taskNotes.createdAt, fromLocalInput(`${addDays(to, 1)}T00:00`))));
  return rows.filter((r) => noteIsVisible(viewer, r.n))
    .map(({ n, author, task }) => ({ id: n.id, at: n.createdAt, authorId: n.authorId, author, task, text: n.text, private: n.visibleTo !== null }));
}
