import { and, desc, eq, gt, ne, notExists, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../db/client.ts';
import { staff, taskEvents, tasks } from '../db/schema.ts';
import { seesTaskUpdates, toldOfEveryTask, type Viewer } from '../lib/roles.ts';
import type { TaskStatus } from '../lib/work.ts';

const DAYS = 7;
export const MAX_UPDATES = 50;
/** `at` is an ISO time, so the same value comes from the page and from /updates. */
export type TaskUpdate = { id: string; who: string; task: string; day: string; status: TaskStatus; forAll: boolean; at: string; isNew: boolean };

/** Status changes by others in the last days, newest first, for the bell on top of every page. null: not for this person. */
export async function taskUpdates(db: Db, viewer: Viewer, now: Date): Promise<TaskUpdate[] | null> {
  if (!seesTaskUpdates(viewer.role)) return null;
  const [[me], rows] = await Promise.all([
    db.select({ seen: staff.updatesSeenAt }).from(staff).where(eq(staff.id, viewer.id)),
    db.select({ id: taskEvents.id, who: staff.name, task: tasks.title, day: tasks.day, status: taskEvents.status, forAll: taskEvents.forAll, at: taskEvents.at })
      .from(taskEvents).innerJoin(staff, eq(staff.id, taskEvents.staffId)).innerJoin(tasks, eq(tasks.id, taskEvents.taskId))
      .where(and(ne(taskEvents.staffId, viewer.id), gt(taskEvents.at, new Date(now.getTime() - DAYS * 86_400_000))))
      .orderBy(desc(taskEvents.at)).limit(MAX_UPDATES),
  ]);
  return rows.map((r) => ({ ...r, at: r.at.toISOString(), isNew: !me?.seen || r.at > me.seen }));
}

/** until: the newest one that was on screen, so one that arrives meanwhile stays new. */
export async function markUpdatesSeen(db: Db, viewer: Viewer, until: Date, now: Date): Promise<{ ok: true }> {
  const at = (until < now ? until : now).toISOString();
  if (seesTaskUpdates(viewer.role)) {
    await db.update(staff).set({ updatesSeenAt: sql`greatest(${staff.updatesSeenAt}, ${at}::timestamptz)` }).where(eq(staff.id, viewer.id));
  }
  return { ok: true };
}

/** by: who gave the task, if that is someone else. */
export type Completed = { id: string; who: string; task: string; by: string | null; at: string };
const later = alias(taskEvents, 'later');
const giver = alias(staff, 'giver');

/** Tasks this person gave, or for the CEO all tasks, that others completed since the last message about it was closed, newest first. One set back to another status is left out. */
export async function completedForMe(db: Db, viewer: Viewer, now: Date): Promise<Completed[]> {
  const rows = await db.select({ id: taskEvents.id, who: staff.name, task: tasks.title, giverId: tasks.createdBy, giver: giver.name, at: taskEvents.at })
    .from(taskEvents).innerJoin(tasks, and(eq(tasks.id, taskEvents.taskId), toldOfEveryTask(viewer.role) ? undefined : eq(tasks.createdBy, viewer.id)))
    .innerJoin(staff, eq(staff.id, taskEvents.staffId)).innerJoin(giver, eq(giver.id, tasks.createdBy))
    .where(and(
      eq(taskEvents.status, 'completed'), ne(taskEvents.staffId, viewer.id), gt(taskEvents.at, new Date(now.getTime() - DAYS * 86_400_000)),
      sql`${taskEvents.at} > coalesce((select ${staff.completedSeenAt} from ${staff} where ${staff.id} = ${viewer.id}), '-infinity'::timestamptz)`,
      notExists(db.select({ one: sql`1` }).from(later).where(and(
        eq(later.taskId, taskEvents.taskId), gt(later.at, taskEvents.at),
        or(eq(later.staffId, taskEvents.staffId), and(eq(later.forAll, true), ne(later.status, 'completed'))),
      ))),
    )).orderBy(desc(taskEvents.at)).limit(MAX_UPDATES);
  return rows.map(({ giverId, giver: name, ...r }) => ({ ...r, by: giverId === viewer.id ? null : name, at: r.at.toISOString() }));
}

export async function markCompletedSeen(db: Db, viewer: Viewer, until: Date, now: Date): Promise<{ ok: true }> {
  const at = (until < now ? until : now).toISOString();
  await db.update(staff).set({ completedSeenAt: sql`greatest(${staff.completedSeenAt}, ${at}::timestamptz)` }).where(eq(staff.id, viewer.id));
  return { ok: true };
}

/** What the top of every page shows. updates: null for everyone but the CEO and Admin. */
export async function notices(db: Db, viewer: Viewer, now: Date) {
  const [updates, completed] = await Promise.all([taskUpdates(db, viewer, now), completedForMe(db, viewer, now)]);
  return { updates, completed };
}
export type Notices = Awaited<ReturnType<typeof notices>>;
