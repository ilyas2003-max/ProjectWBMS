'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getDb } from '@/db/index.ts';
import { MAX_CLIENT_ROWS } from '@/lib/client-sheet.ts';
import { deviceName } from '@/lib/device.ts';
import { isPin, normalPhone } from '@/lib/pin.ts';
import { canRecordVoice, homeFor, ROLES } from '@/lib/roles.ts';
import { SLOTS } from '@/lib/rules.ts';
import { fromLocalInput, isDay } from '@/lib/time.ts';
import { ADVANCE_KINDS, CATEGORIES, EXPENSE_TYPES, parseAmount, PRIORITIES, TASK_STATUSES } from '@/lib/work.ts';
import * as auth from '@/server/login.ts';
import * as money from '@/server/money.ts';
import { importClients, type ImportResult } from '@/server/clients.ts';
import { deleteRecord, RECORDS } from '@/server/delete.ts';
import * as people from '@/server/people.ts';
import { placeName } from '@/server/place.ts';
import * as reports from '@/server/reports.ts';
import { clearToken, getToken, requireViewer, setToken, setViewAs } from '@/server/session.ts';
import { markCompletedSeen, markUpdatesSeen } from '@/server/updates.ts';
import * as tasks from '@/server/tasks.ts';

export type FormState = { ok: boolean; error?: string } | null;
const field = (f: FormData, k: string) => String(f.get(k) ?? '').trim();
const fail = (e: z.ZodError): reports.Fail => ({ ok: false, error: e.issues[0]?.message ?? 'Check what you entered.' });

const device = async () => deviceName((await headers()).get('user-agent'));

export async function loginAction(_: FormState, f: FormData): Promise<FormState> {
  const r = await auth.login(await getDb(), field(f, 'phone'), field(f, 'pin'), new Date(), await device());
  if (!r.ok) return r;
  await setToken(r.token);
  redirect(homeFor(r.role));
}

export async function logoutAction() {
  const token = await getToken();
  if (token) await auth.logout(await getDb(), token, new Date(), await device());
  await clearToken();
  redirect('/login');
}

/** Does nothing unless login is switched off (see session.ts). */
export async function viewAsAction(f: FormData) {
  await setViewAs(field(f, 'id'));
  redirect('/');
}

const clientChoice = z.object({ ids: z.array(z.uuid()).max(50), newName: z.string().trim().max(100), newPhone: z.string().max(30).optional() });
const fileIds = z.array(z.uuid()).max(10, 'Attach at most 10 files.');

const reportSchema = z.object({
  slot: z.enum(SLOTS),
  text: z.string().trim().min(1, 'Write your report first.').max(5000),
  note: z.string().trim().max(2000).optional(),
  reason: z.string().max(500).optional(),
  location: z.object({
    lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), accuracyM: z.number().nonnegative().optional(),
  }).optional(),
  clients: clientChoice.optional(),
  photoIds: fileIds.optional(),
});

export async function submitReportAction(input: unknown): Promise<reports.SubmitResult> {
  const viewer = await requireViewer();
  const p = reportSchema.safeParse(input);
  if (!p.success) return fail(p.error);
  const r = await reports.submitReport(await getDb(), viewer, p.data, new Date(), placeName);
  if (r.ok) revalidatePath('/', 'layout');
  return r;
}

/** The address of the location just found, shown before the report is sent. Nothing is saved. */
export async function placeNameAction(input: unknown): Promise<string> {
  await requireViewer();
  const p = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).safeParse(input);
  return p.success ? placeName(p.data) : '';
}

const personSchema = z.object({
  id: z.union([z.uuid(), z.literal('').transform(() => null)]),
  name: z.string().trim().min(1, 'Enter a name.').max(100),
  phone: z.string().transform((v, ctx) => normalPhone(v) ?? (ctx.addIssue('Enter a 10-digit phone number.'), z.NEVER)),
  role: z.enum(ROLES),
  designation: z.string().trim().max(100).transform((v) => v || null),
  departmentId: z.union([z.uuid(), z.literal('').transform(() => null)]),
  active: z.literal('on').optional().transform(Boolean),
  pin: z.string().refine((v) => v === '' || isPin(v), 'The PIN must be 4 digits.').transform((v) => v || undefined),
});

export async function savePersonAction(_: FormState, f: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  const p = personSchema.safeParse(Object.fromEntries(f));
  if (!p.success) return fail(p.error);
  const { id, ...input } = p.data;
  const r = await people.savePerson(await getDb(), viewer, id, input);
  if (r.ok) revalidatePath('/', 'layout');
  return r;
}

export async function addDepartmentAction(_: FormState, f: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  const p = z.string().min(1, 'Enter a department name.').max(60).safeParse(field(f, 'name'));
  if (!p.success) return fail(p.error);
  const r = await people.addDepartment(await getDb(), viewer, p.data);
  if (r.ok) revalidatePath('/', 'layout');
  return r;
}

export async function changePinAction(_: FormState, f: FormData): Promise<FormState> {
  const viewer = await requireViewer();
  const next = field(f, 'next');
  if (!isPin(next)) return { ok: false, error: 'The new PIN must be 4 digits.' };
  return people.changeOwnPin(await getDb(), viewer, field(f, 'current'), next, new Date(), await getToken());
}

export type Result = { ok: true } | reports.Fail;
const done = <T extends { ok: boolean }>(r: T): T => {
  if (r.ok) revalidatePath('/', 'layout');
  return r;
};
const ids = (f: FormData, k: string) => f.getAll(k).map(String).filter(Boolean);
const clientsIn = (f: FormData) => ({ ids: ids(f, 'clientIds'), newName: field(f, 'newClient'), newPhone: field(f, 'newClientPhone') });
const optional = (f: FormData, k: string) => field(f, k) || null;

const taskSchema = z.object({
  title: z.string().max(300),
  details: z.string().max(5000),
  priority: z.enum(PRIORITIES, 'Choose a priority.'),
  targets: z.array(z.string().transform((v, ctx): tasks.Target => {
    const [kind, id] = v.split(':');
    if (kind === 'everyone') return { kind };
    if ((kind === 'person' || kind === 'department') && z.uuid().safeParse(id).success) return { kind, id };
    ctx.addIssue('Choose who should do this task.');
    return z.NEVER;
  })).min(1, 'Choose who should do this task.').max(500),
  dueDay: z.string().refine(isDay, 'Check the due date.').nullable(),
  remindAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, 'Check the reminder time.').transform(fromLocalInput).nullable(),
  clients: clientChoice, fileIds, voiceId: z.uuid().nullable(),
}).refine((t) => t.title || t.voiceId, 'Write the task first.').transform((t) => ({ ...t, title: t.title || 'Voice task' }));

export async function createTaskAction(f: FormData): Promise<Result> {
  const viewer = await requireViewer();
  const p = taskSchema.safeParse({
    title: field(f, 'title'), details: field(f, 'details'), priority: field(f, 'priority'), targets: ids(f, 'target'),
    dueDay: optional(f, 'dueDay'), remindAt: optional(f, 'remindAt'), clients: clientsIn(f), fileIds: ids(f, 'fileIds'), voiceId: optional(f, 'voiceId'),
  });
  if (!p.success) return fail(p.error);
  return done(await tasks.createTask(await getDb(), viewer, p.data, new Date()));
}

/** all: for everyone the task was given to, not only yourself. */
export async function taskStatusAction(id: string, status: string, all: boolean): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.object({ id: z.uuid(), status: z.enum(TASK_STATUSES), all: z.boolean() }).safeParse({ id, status, all });
  if (!p.success) return fail(p.error);
  return done(await tasks.setTaskStatus(await getDb(), viewer, p.data.id, p.data.status, new Date(), p.data.all));
}

export async function seenUpdatesAction(until: string): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.iso.datetime().safeParse(until);
  if (!p.success) return fail(p.error);
  return done(await markUpdatesSeen(await getDb(), viewer, new Date(p.data), new Date()));
}

export async function seenCompletedAction(until: string): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.iso.datetime().safeParse(until);
  if (!p.success) return fail(p.error);
  return done(await markCompletedSeen(await getDb(), viewer, new Date(p.data), new Date()));
}

export async function deleteTaskAction(id: string): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.uuid().safeParse(id);
  if (!p.success) return fail(p.error);
  return done(await tasks.deleteTask(await getDb(), viewer, p.data));
}

/** Every delete that is asked about first in DeleteButton. */
export async function deleteAction(kind: string, id: string): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.object({ kind: z.enum(['person', 'department', ...RECORDS]), id: z.uuid() }).safeParse({ kind, id });
  if (!p.success) return fail(p.error);
  const db = await getDb();
  if (p.data.kind === 'person') return done(await people.deletePerson(db, viewer, p.data.id));
  if (p.data.kind === 'department') return done(await people.deleteDepartment(db, viewer, p.data.id));
  return done(await deleteRecord(db, viewer, p.data.kind, p.data.id, new Date()));
}

export async function addNoteAction(f: FormData): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.object({
    id: z.uuid(), text: z.string().max(2000), visibleTo: z.array(z.uuid()).max(500).nullable(), fileIds,
  }).safeParse({
    id: field(f, 'id'), text: field(f, 'text'), fileIds: ids(f, 'fileIds'), visibleTo: f.get('private') ? ids(f, 'visibleTo') : null,
  });
  if (!p.success) return fail(p.error);
  const { id, ...note } = p.data;
  // The CEO may send a voice note without any text.
  if (!note.text && note.fileIds.length && canRecordVoice(viewer.role)) note.text = 'Voice note';
  if (!note.text) return { ok: false, error: 'Write a note first.' };
  return done(await tasks.addNote(await getDb(), viewer, id, note, new Date()));
}

const amount = z.string().transform((v, ctx) => parseAmount(v) ?? (ctx.addIssue('Enter an amount, for example 250 or 250.50.'), z.NEVER));

export async function saveExpenseAction(f: FormData): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.object({
    id: z.uuid().nullable(), category: z.enum(CATEGORIES, 'Choose a category.'), type: z.enum(EXPENSE_TYPES, 'Choose a type.'),
    amountPaise: amount, details: z.string().min(1, 'Write what this expense was for.').max(500), clients: clientChoice,
    billId: z.uuid().nullable(), beforeId: z.uuid().nullable(), afterId: z.uuid().nullable(),
  }).safeParse({
    id: optional(f, 'id'), category: field(f, 'category'), type: field(f, 'type'), amountPaise: field(f, 'amount'),
    details: field(f, 'details'), clients: clientsIn(f), billId: optional(f, 'billId'),
    beforeId: optional(f, 'beforeId'), afterId: optional(f, 'afterId'),
  });
  if (!p.success) return fail(p.error);
  const { id, ...input } = p.data;
  return done(await money.saveExpense(await getDb(), viewer, id, input, new Date()));
}

export async function deleteExpenseAction(id: string): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.uuid().safeParse(id);
  if (!p.success) return fail(p.error);
  return done(await money.deleteExpense(await getDb(), viewer, p.data, new Date()));
}

export async function requestAdvanceAction(f: FormData): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.object({ kind: z.enum(ADVANCE_KINDS), amountPaise: amount, reason: z.string().min(1, 'Write the purpose.').max(500) })
    .safeParse({ kind: field(f, 'kind'), amountPaise: field(f, 'amount'), reason: field(f, 'reason') });
  if (!p.success) return fail(p.error);
  return done(await money.requestAdvance(await getDb(), viewer, p.data, new Date()));
}

export async function decideAdvanceAction(id: string, approve: boolean): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.object({ id: z.uuid(), approve: z.boolean() }).safeParse({ id, approve });
  if (!p.success) return fail(p.error);
  return done(await money.decideAdvance(await getDb(), viewer, p.data.id, p.data.approve, new Date()));
}

/** save: false only says what would be added. */
export async function importClientsAction(rows: unknown, save: boolean): Promise<ImportResult> {
  await requireViewer(); // like a single new client, anyone signed in may add them
  const p = z.object({
    rows: z.array(z.object({ row: z.number().int(), name: z.string().max(1000), phone: z.string().max(1000) })).min(1).max(MAX_CLIENT_ROWS), save: z.boolean(),
  }).safeParse({ rows, save });
  if (!p.success) return fail(p.error);
  const r = await importClients(await getDb(), p.data.rows, p.data.save);
  return p.data.save ? done(r) : r;
}

/** "13:00" -> 780 */
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Check the times.').transform((v) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3)));

export async function saveSettingsAction(f: FormData): Promise<Result> {
  const viewer = await requireViewer();
  const p = z.object({
    attendanceCutoff: clock, morningCloses: clock, afternoonDeadline: clock, closingDeadline: clock, closingCloses: clock,
    lateGrace: z.coerce.number('Check the late grace.').int().min(0).max(120, 'The late grace can be at most 120 minutes.'),
  }).safeParse(Object.fromEntries(f));
  if (!p.success) return fail(p.error);
  return done(await reports.saveSettings(await getDb(), viewer, p.data));
}
