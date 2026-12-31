import { and, asc, desc, eq, gte, inArray, lt, lte, ne, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { oneOf, together, type Db } from '../db/client.ts';
import { departments, staff, taskNotes, tasks } from '../db/schema.ts';
import { assignsMany, canRecordVoice, isTop, seesEveryone, type Role, type Viewer } from '../lib/roles.ts';
import { addDays, fromLocalInput, localTime } from '../lib/time.ts';
import type { FileRef, Priority, TaskStatus } from '../lib/work.ts';
import { clientNames, NO_CLIENTS, resolveClients, type ClientChoice } from './clients.ts';
import { attach, checkFiles, filesOf } from './files.ts';
import type { Fail } from './reports.ts';

type Row = typeof tasks.$inferSelect;
export type Target = { kind: 'person' | 'department'; id: string } | { kind: 'everyone' };
export type TaskInput = {
  title: string; details?: string; priority: Priority; targets: Target[]; dueDay?: string | null; remindAt?: Date | null;
  clients?: ClientChoice; fileIds?: string[]; voiceId?: string | null;
};
export type Note = { id: string; text: string; author: string; at: Date; private: boolean; files: FileRef[] };
export type TaskView = Pick<Row, 'id' | 'title' | 'details' | 'priority' | 'status' | 'day' | 'dueDay' | 'remindAt' | 'createdAt' | 'completedDay' | 'assigneeIds' | 'departmentIds' | 'everyone' | 'clientIds'> & {
  createdBy: string; creatorRole: Role; target: string; clients: string[]; files: FileRef[]; voice: FileRef[]; notes: Note[];
  mayUpdate: boolean; mayDelete: boolean;
};

/** The task is this person's work. */
export const isFor = (p: { id: string; departmentId: string | null }, t: Pick<Row, 'everyone' | 'assigneeIds' | 'departmentIds'>) =>
  t.everyone || t.assigneeIds.includes(p.id) || (p.departmentId !== null && t.departmentIds.includes(p.departmentId));
const listHas = (list: typeof tasks.assigneeIds, id: string) => sql`exists (select 1 from json_each(${list}) where value = ${id})`;
const forMe = (v: Viewer) => or(
  eq(tasks.everyone, true), listHas(tasks.assigneeIds, v.id), v.departmentId ? listHas(tasks.departmentIds, v.departmentId) : undefined,
);

function visible(v: Viewer): SQL | undefined {
  if (seesEveryone(v.role)) return undefined;
  const team = v.role === 'manager' && v.departmentId
    ? sql`exists (select 1 from json_each(${tasks.assigneeIds}) j join ${staff} on ${staff.id} = j.value where ${staff.departmentId} = ${v.departmentId})` : undefined;
  return or(forMe(v), eq(tasks.createdBy, v.id), team);
}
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
  if (input.targets.length > 1 && !assignsMany(viewer.role)) return { ok: false, error: 'Choose one person or department.' };
  for (const [from, list] of [[staff, people], [departments, depts]] as const) {
    if (!list.length) continue;
    const found = await db.select({ id: from.id }).from(from).where(and(oneOf(from.id, list), eq(from.active, true)));
    if (found.length !== list.length) return { ok: false, error: 'Choose who should do this task.' };
  }
  const { day } = localTime(now);
  if (input.dueDay && input.dueDay < day) return { ok: false, error: 'The due date is in the past.' };
  if (input.remindAt && input.remindAt <= now) return { ok: false, error: 'The reminder time is in the past.' };
  if (input.voiceId && !canRecordVoice(viewer.role)) return { ok: false, error: 'Only the CEO and COO can add a voice note.' };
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

export async function setTaskStatus(db: Db, viewer: Viewer, id: string, status: TaskStatus, now: Date): Promise<{ ok: true } | Fail> {
  const t = await findTask(db, viewer, id);
  if (!t || !mayUpdate(viewer, t)) return GONE;
  await db.update(tasks).set({ status, completedDay: status === 'completed' ? localTime(now).day : null }).where(eq(tasks.id, id));
  return { ok: true };
}

export async function deleteTask(db: Db, viewer: Viewer, id: string): Promise<{ ok: true } | Fail> {
  const gone = await db.delete(tasks).where(and(eq(tasks.id, id), eq(tasks.createdBy, viewer.id))).returning({ id: tasks.id });
  return gone.length ? { ok: true } : GONE;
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

const creator = alias(staff, 'creator');

async function view(db: Db, viewer: Viewer, where: SQL | undefined): Promise<TaskView[]> {
  const rows = await db.select({ t: tasks, createdBy: creator.name, creatorRole: creator.role })
    .from(tasks).innerJoin(creator, eq(creator.id, tasks.createdBy)).where(and(visible(viewer), where)).orderBy(desc(tasks.createdAt));
  if (!rows.length) return [];
  const ids = rows.map((r) => r.t.id);
  const [names, taskFiles, voice, noteRows, staffRows, deptRows] = await Promise.all([
    clientNames(db), filesOf(db, 'task', ids), filesOf(db, 'voice', ids),
    db.select({ n: taskNotes, author: staff.name }).from(taskNotes).innerJoin(staff, eq(staff.id, taskNotes.authorId))
      .where(oneOf(taskNotes.taskId, ids)).orderBy(asc(taskNotes.createdAt)),
    db.select({ id: staff.id, name: staff.name }).from(staff), db.select({ id: departments.id, name: departments.name }).from(departments),
  ]);
  const person = new Map(staffRows.map((p) => [p.id, p.name]));
  const dept = new Map(deptRows.map((d) => [d.id, `${d.name} department`]));
  const targetOf = (t: Row) => (t.everyone ? 'Everyone'
    : [...t.departmentIds.map((id) => dept.get(id)), ...t.assigneeIds.map((id) => person.get(id))].filter(Boolean).join(', '));
  const notes = noteRows.filter((r) => noteIsVisible(viewer, r.n));
  const noteFiles = await filesOf(db, 'note', notes.map((r) => r.n.id));
  return rows.map(({ t, createdBy, creatorRole }) => ({
    ...t, createdBy, creatorRole, target: targetOf(t),
    clients: names(t.clientIds), files: taskFiles.get(t.id) ?? [], voice: voice.get(t.id) ?? [],
    notes: notes.filter((r) => r.n.taskId === t.id).map(({ n, author }) => ({
      id: n.id, text: n.text, author, at: n.createdAt, private: n.visibleTo !== null, files: noteFiles.get(n.id) ?? [],
    })),
    mayUpdate: mayUpdate(viewer, t), mayDelete: t.createdBy === viewer.id,
  }));
}

export type TaskTab = 'mine' | 'top' | 'given';
/** A reminder is shown from the start of its day until the task is completed. */
export const remindsToday = (t: Pick<Row, 'remindAt' | 'status'>, today: string) =>
  t.remindAt !== null && t.status !== 'completed' && localTime(t.remindAt).day <= today;

/** Today's tasks and older ones still open. Reminders first, then open before completed, then by priority. */
export async function listTasks(db: Db, viewer: Viewer, tab: TaskTab, now: Date): Promise<TaskView[]> {
  const today = localTime(now).day;
  const list = await view(db, viewer, and(
    tab === 'given' ? eq(tasks.createdBy, viewer.id) : forMe(viewer),
    tab === 'top' ? inArray(creator.role, ['ceo', 'coo']) : undefined,
    or(eq(tasks.day, today), ne(tasks.status, 'completed'), eq(tasks.completedDay, today)),
  ));
  const rank = (t: TaskView) =>
    (remindsToday(t, today) ? 0 : 10) + (t.status === 'completed' ? 5 : 0) + { high: 0, medium: 1, low: 2 }[t.priority];
  return list.sort((a, b) => rank(a) - rank(b));
}

export const tasksBetween = (db: Db, viewer: Viewer, from: string, to: string) =>
  view(db, viewer, and(gte(tasks.day, from), lte(tasks.day, to)));

/** Notes written on these days, on any task the viewer may see. */
export async function notesBetween(db: Db, viewer: Viewer, from: string, to: string) {
  const rows = await db.select({ n: taskNotes, author: staff.name, task: tasks.title }).from(taskNotes)
    .innerJoin(tasks, eq(tasks.id, taskNotes.taskId)).innerJoin(staff, eq(staff.id, taskNotes.authorId))
    .where(and(visible(viewer), gte(taskNotes.createdAt, fromLocalInput(`${from}T00:00`)), lt(taskNotes.createdAt, fromLocalInput(`${addDays(to, 1)}T00:00`))));
  return rows.filter((r) => noteIsVisible(viewer, r.n))
    .map(({ n, author, task }) => ({ at: n.createdAt, authorId: n.authorId, author, task, text: n.text, private: n.visibleTo !== null }));
}
