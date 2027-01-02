import { and, asc, eq, isNull, lt, type SQL } from 'drizzle-orm';
import { oneOf, type Db } from '../db/client.ts';
import { dailyReports, files, staff, taskNotes } from '../db/schema.ts';
import { canRecordVoice, canSee, seesMoney, type Viewer } from '../lib/roles.ts';
import { MAX_FILE_MB, type FileRef } from '../lib/work.ts';
import type { Fail } from './reports.ts';
import { findTask, noteIsVisible } from './tasks.ts';

type Kind = NonNullable<typeof files.$inferSelect.kind>;

/** Types the browser may show in the page. Everything else is only ever downloaded. */
export const SHOWN = /^(image\/(png|jpeg|webp|gif)|audio\/(webm|mp4|ogg|mpeg)|application\/pdf)$/;

/** Also by name: a device does not always say that a file is sound. */
const SOUND = /[.](aac|amr|flac|m4a|mp3|oga|ogg|opus|wav|weba|wma)$/i;

export async function saveFile(
  db: Db, viewer: Viewer, f: { name: string; mime: string; data: Uint8Array }, now: Date,
): Promise<{ ok: true; file: FileRef } | Fail> {
  if (!f.data.length) return { ok: false, error: 'This file is empty.' };
  if (f.data.length > MAX_FILE_MB * 1024 * 1024) return { ok: false, error: `The file is larger than ${MAX_FILE_MB} MB.` };
  const mime = f.mime.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
  if ((mime.startsWith('audio/') || SOUND.test(f.name.trim())) && !canRecordVoice(viewer.role)) return { ok: false, error: 'Only the CEO can send a voice note.' };
  // Files chosen in a form that was never sent.
  await dropContent(db, await db.delete(files).where(and(
    eq(files.ownerId, viewer.id), isNull(files.kind), lt(files.createdAt, new Date(now.getTime() - 86_400_000)),
  )).returning({ id: files.id }));
  const id = crypto.randomUUID();
  await db.files.put(id, f.data);
  const [file] = await db.insert(files).values({ id, ownerId: viewer.id, name: f.name.slice(0, 200) || 'file', mime, createdAt: now })
    .returning({ id: files.id, name: files.name, mime: files.mime });
  return { ok: true, file };
}

/** The rows are already gone; this removes what they stood for. */
export const dropContent = (db: Db, gone: { id: string }[]) => Promise.all(gone.map((f) => db.files.remove(f.id)));

const free = (viewer: Viewer, ids: string[]) => and(oneOf(files.id, ids), eq(files.ownerId, viewer.id), isNull(files.kind));

/** Only your own files that are not attached to anything yet. Returns a problem, or null. */
export async function checkFiles(db: Db, viewer: Viewer, ids: string[], only?: RegExp): Promise<Fail | null> {
  if (!ids.length) return null;
  const found = await db.select({ mime: files.mime }).from(files).where(free(viewer, ids));
  if (found.length !== new Set(ids).size) return { ok: false, error: 'An attached file is no longer available. Attach it again.' };
  if (only && found.some((f) => !only.test(f.mime))) return { ok: false, error: 'This type of file cannot be used here.' };
  return null;
}
/** The step that attaches them, to be saved together with what they belong to. */
export const attach = (db: Db, viewer: Viewer, ids: string[], kind: Kind, refId: string | SQL) =>
  (ids.length ? [db.update(files).set({ kind, refId }).where(free(viewer, ids))] : []);

/** Names only, grouped by what they belong to. The caller has already checked who may see those. */
export async function filesOf(db: Db, kind: Kind, refIds: string[]): Promise<Map<string, FileRef[]>> {
  const out = new Map<string, FileRef[]>();
  if (!refIds.length) return out;
  const rows = await db.select({ id: files.id, name: files.name, mime: files.mime, refId: files.refId }).from(files)
    .where(and(eq(files.kind, kind), oneOf(files.refId, refIds))).orderBy(asc(files.createdAt));
  for (const { refId, ...f } of rows) out.set(refId!, [...(out.get(refId!) ?? []), f]);
  return out;
}

async function maySee(db: Db, viewer: Viewer, f: { ownerId: string; kind: Kind | null; refId: string | null }): Promise<boolean> {
  if (f.ownerId === viewer.id) return true;
  if (!f.kind || !f.refId) return false;
  if (f.kind === 'task' || f.kind === 'voice') return (await findTask(db, viewer, f.refId)) !== null;
  if (f.kind === 'note') {
    const [n] = await db.select().from(taskNotes).where(eq(taskNotes.id, f.refId));
    return Boolean(n && noteIsVisible(viewer, n) && await findTask(db, viewer, n.taskId));
  }
  // Bills and photos of an expense.
  if (f.kind !== 'report') return seesMoney(viewer.role);
  const [p] = await db.select({ id: staff.id, departmentId: staff.departmentId }).from(dailyReports)
    .innerJoin(staff, eq(staff.id, dailyReports.staffId)).where(eq(dailyReports.id, f.refId));
  return Boolean(p && canSee(viewer, p));
}

export async function readFile(db: Db, viewer: Viewer, id: string) {
  const [f] = await db.select().from(files).where(eq(files.id, id));
  if (!f || !(await maySee(db, viewer, f))) return null;
  const data = await db.files.get(f.id);
  return data && { ...f, data };
}
