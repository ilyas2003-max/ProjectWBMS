import { and, eq, inArray, or, sql } from 'drizzle-orm';
import { oneOf, together, type Db } from '../db/client.ts';
import {
  advances, attendance, attendanceComments, clients, dailyReports, expenses, files, staff, taskNotes, taskProgress, tasks,
} from '../db/schema.ts';
import { deletesAnything, type Viewer } from '../lib/roles.ts';
import { dropContent } from './files.ts';
import { attendanceAgain, type Fail } from './reports.ts';
import { listHas } from './tasks.ts';

/** What only the CEO may delete, whoever it belongs to and however old it is. Accounts and departments are in people.ts. */
export const RECORDS = ['report', 'task', 'note', 'expense', 'advance', 'client'] as const;
export type RecordKind = (typeof RECORDS)[number];
type FileKind = NonNullable<typeof files.$inferSelect.kind>;

const on = (kinds: FileKind[], ids: string[]) => and(inArray(files.kind, kinds), oneOf(files.refId, ids));
const filesOnTasks = (taskIds: string[], noteIds: string[]) => or(on(['task', 'voice'], taskIds), on(['note'], noteIds));
/** `list` without one id. */
const without = (list: typeof tasks.assigneeIds | typeof tasks.clientIds | typeof taskNotes.visibleTo | typeof dailyReports.clientIds, id: string) => sql`${list} - ${id}::text`;

/** A task with its notes and files. Whoever calls this has checked that it may go. */
export async function removeTask(db: Db, id: string) {
  const gone = await db.transaction(async (tx) => {
    const notes = await tx.select({ id: taskNotes.id }).from(taskNotes).where(eq(taskNotes.taskId, id));
    const out = await tx.delete(files).where(filesOnTasks([id], notes.map((n) => n.id))).returning({ id: files.id });
    await tx.delete(tasks).where(eq(tasks.id, id)); // its notes and everyone's progress go with it
    return out;
  });
  await dropContent(db, gone);
}

export async function deleteRecord(db: Db, viewer: Viewer, kind: RecordKind, id: string, now: Date): Promise<{ ok: true } | Fail> {
  if (!deletesAnything(viewer.role)) return { ok: false, error: 'Only the CEO can delete this.' };
  if (kind === 'task') await removeTask(db, id);
  else if (kind === 'advance') await db.delete(advances).where(eq(advances.id, id));
  else if (kind === 'client') {
    // What was done for the client stays, without its name.
    await together(db, [
      db.update(dailyReports).set({ clientIds: without(dailyReports.clientIds, id) }).where(listHas(dailyReports.clientIds, id)),
      db.update(tasks).set({ clientIds: without(tasks.clientIds, id) }).where(listHas(tasks.clientIds, id)),
      db.update(expenses).set({ clientId: null }).where(eq(expenses.clientId, id)),
      db.delete(clients).where(eq(clients.id, id)),
    ]);
  } else {
    const [table, fileKinds] = ({
      report: [dailyReports, ['report']], note: [taskNotes, ['note']], expense: [expenses, ['expense', 'before', 'after']],
    } satisfies Record<string, [unknown, FileKind[]]>)[kind];
    const [report] = kind === 'report' ? await db.select({ staffId: dailyReports.staffId, day: dailyReports.day }).from(dailyReports).where(eq(dailyReports.id, id)) : [];
    const gone = await db.transaction(async (tx) => {
      const out = await tx.delete(files).where(on([...fileKinds], [id])).returning({ id: files.id });
      await tx.delete(table).where(eq(table.id, id));
      return out;
    });
    await dropContent(db, gone);
    if (report) await attendanceAgain(db, report.staffId, report.day, now);
  }
  return { ok: true };
}

/** The account with everything this person sent, and the tasks they gave or that were only for them. Whoever calls this has checked that it may go. */
export async function erasePerson(db: Db, id: string) {
  const idsOf = (rows: { id: string }[]) => rows.map((r) => r.id);
  const gone = await db.transaction(async (tx) => {
    const alone = and(eq(tasks.everyone, false), sql`${tasks.assigneeIds} = ${JSON.stringify([id])}::text::jsonb`, sql`${tasks.departmentIds} = '[]'::jsonb`);
    const taskIds = idsOf(await tx.select({ id: tasks.id }).from(tasks).where(or(eq(tasks.createdBy, id), alone)));
    const noteIds = idsOf(await tx.select({ id: taskNotes.id }).from(taskNotes).where(or(eq(taskNotes.authorId, id), oneOf(taskNotes.taskId, taskIds))));
    const reportIds = idsOf(await tx.select({ id: dailyReports.id }).from(dailyReports).where(eq(dailyReports.staffId, id)));
    const expenseIds = idsOf(await tx.select({ id: expenses.id }).from(expenses).where(eq(expenses.staffId, id)));
    const out = await tx.delete(files).where(or(
      eq(files.ownerId, id), filesOnTasks(taskIds, noteIds), on(['report'], reportIds), on(['expense', 'before', 'after'], expenseIds),
    )).returning({ id: files.id });

    await tx.delete(taskNotes).where(oneOf(taskNotes.id, noteIds));
    await tx.delete(tasks).where(oneOf(tasks.id, taskIds));
    await tx.delete(taskProgress).where(eq(taskProgress.staffId, id));
    await tx.update(tasks).set({ assigneeIds: without(tasks.assigneeIds, id) }).where(listHas(tasks.assigneeIds, id));
    await tx.update(tasks).set({ assigneeId: null }).where(eq(tasks.assigneeId, id));
    await tx.update(taskNotes).set({ visibleTo: without(taskNotes.visibleTo, id) }).where(listHas(taskNotes.visibleTo, id));
    await tx.delete(attendanceComments).where(or(eq(attendanceComments.staffId, id), eq(attendanceComments.authorId, id)));
    await tx.delete(attendance).where(eq(attendance.staffId, id));
    await tx.update(attendance).set({ verifiedBy: null, verifiedAt: null }).where(eq(attendance.verifiedBy, id));
    await tx.delete(dailyReports).where(eq(dailyReports.staffId, id));
    await tx.delete(expenses).where(eq(expenses.staffId, id));
    await tx.delete(advances).where(eq(advances.staffId, id));
    await tx.update(advances).set({ decidedBy: null }).where(eq(advances.decidedBy, id));
    await tx.delete(staff).where(eq(staff.id, id)); // sessions and login history go with it
    return out;
  });
  await dropContent(db, gone);
}
