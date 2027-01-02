import { and, asc, desc, eq, gte, lte, ne, or, sql } from 'drizzle-orm';
import { oneOf, together, type Db } from '../db/client.ts';
import { attendance, attendanceComments, dailyReports, departments, settings, staff } from '../db/schema.ts';
import { distanceM, isElsewhere, usualPlace, USUAL_DAYS, type Point } from '../lib/geo.ts';
import {
  canSee, canUseComments, canVerify, isTop, sendsReports, seesEveryone, seesLocationFlag, seesReportNote, seesTeam, type Viewer,
} from '../lib/roles.ts';
import {
  attendanceFor, closesAt, isClosed, reportStatus, SLOTS, type AttendanceStatus, type ReportStatus, type Slot, type Times,
} from '../lib/rules.ts';
import { addDays, daysBetween, formatMinutes, localTime } from '../lib/time.ts';
import type { FileRef } from '../lib/work.ts';
import { clientNames, NO_CLIENTS, resolveClients, type ClientChoice } from './clients.ts';
import { attach, checkFiles, filesOf } from './files.ts';

export type Fail = { ok: false; error: string };
export type Settings = Times & { goLive: string };

export async function getSettings(db: Db): Promise<Settings> {
  const [s] = await db.select().from(settings);
  if (!s) throw new Error('The database is not set up. Run: npm run db:setup');
  return s;
}

export type ReportInput = {
  slot: Slot; text: string; reason?: string;
  /** For the CEO and Admin only. Left out: the saved note stays. Empty: it is removed. */
  note?: string;
  /** Required for a new report. Left out in an edit: the first location stays. */
  location?: Point & { accuracyM?: number };
  /** Left out: the saved clients stay. */
  clients?: ClientChoice;
  /** Photos and other files, added to the ones already there. */
  photoIds?: string[];
};
export type SubmitResult = { ok: true } | Fail
  | { ok: false; needsReason: true; distanceKm: string; usualPlace: string };

export async function submitReport(
  db: Db, viewer: Viewer, input: ReportInput, now: Date, placeName: (p: Point) => Promise<string>,
): Promise<SubmitResult> {
  if (!sendsReports(viewer.role)) return { ok: false, error: 'The CEO does not send daily reports.' };
  const { day } = localTime(now);
  const times = await getSettings(db);
  const mine = and(eq(dailyReports.staffId, viewer.id), eq(dailyReports.day, day), eq(dailyReports.slot, input.slot));
  const [existing] = await db.select().from(dailyReports).where(mine);

  if (!existing && isClosed(input.slot, times, now)) {
    return { ok: false, error: `The ${input.slot} report closed at ${formatMinutes(closesAt(input.slot, times)!)}.` };
  }
  if (!existing && !input.location) return { ok: false, error: 'Add your location before submitting.' };

  const photoIds = input.photoIds ?? [];
  const bad = await checkFiles(db, viewer, photoIds);
  if (bad) return bad;

  let where = null;
  if (input.location) {
    const past = await db.select({ lat: dailyReports.lat, lng: dailyReports.lng, place: dailyReports.place })
      .from(dailyReports).where(and(
        eq(dailyReports.staffId, viewer.id), gte(dailyReports.day, addDays(day, -USUAL_DAYS)),
        existing ? ne(dailyReports.id, existing.id) : undefined,
      )).orderBy(desc(dailyReports.submittedAt));
    const usual = usualPlace(past);
    const away = usual ? distanceM(usual, input.location) : 0;
    const different = usual !== null && isElsewhere(away, input.location.accuracyM);
    const reason = input.reason?.trim() ?? '';
    if (different && reason.length < 5) {
      return { ok: false, needsReason: true, distanceKm: (away / 1000).toFixed(1), usualPlace: usual.place };
    }
    where = {
      lat: input.location.lat, lng: input.location.lng, accuracyM: input.location.accuracyM ?? null,
      place: await placeName(input.location),
      differentLocation: different, distanceM: usual ? Math.round(away) : null,
      usualPlace: usual?.place ?? null, locationReason: different ? reason : null,
    };
  }

  const clientIds = input.clients || !existing ? await resolveClients(db, input.clients ?? NO_CLIENTS) : existing.clientIds;
  if (!Array.isArray(clientIds)) return clientIds;
  const changes = { text: input.text, clientIds, updatedAt: now, ...(input.note !== undefined && { note: input.note.trim() || null }) };
  await together(db, [
    where ? db.insert(dailyReports).values({ staffId: viewer.id, day, slot: input.slot, submittedAt: now, ...changes, ...where })
      .onConflictDoUpdate({ target: [dailyReports.staffId, dailyReports.day, dailyReports.slot], set: { ...changes, ...where } })
      : db.update(dailyReports).set(changes).where(mine),
    ...attach(db, viewer, photoIds, 'report', sql`(select ${dailyReports.id} from ${dailyReports} where ${mine})`),
  ]);
  await recordAttendance(db, viewer.id, day, times, now);
  return { ok: true };
}

/** Works it out from the reports of the day, again if another report arrived meanwhile, so two sent together are both counted. */
async function recordAttendance(db: Db, staffId: string, day: string, times: Settings, now: Date) {
  const sent = () => db.select({ slot: dailyReports.slot, submittedAt: dailyReports.submittedAt }).from(dailyReports)
    .where(and(eq(dailyReports.staffId, staffId), eq(dailyReports.day, day)));
  for (let reports = await sent(), counted = -1; reports.length !== counted; reports = await sent()) {
    counted = reports.length;
    const result = attendanceFor(day, reports, times, now);
    if (!result) return; // before the attendance time with no morning report: nothing to record yet
    // A reviewer confirmed the old status, not a new one.
    const keep = (column: typeof attendance.verifiedBy | typeof attendance.verifiedAt) =>
      sql`case when ${attendance.status} = excluded.status then ${column} end`;
    await db.insert(attendance).values({ staffId, day, ...result }).onConflictDoUpdate({
      target: [attendance.staffId, attendance.day], set: { ...result, verifiedBy: keep(attendance.verifiedBy), verifiedAt: keep(attendance.verifiedAt) },
    });
  }
}

/** After a report was deleted. */
export async function attendanceAgain(db: Db, staffId: string, day: string, now: Date) {
  const times = await getSettings(db);
  const left = await db.select({ slot: dailyReports.slot, submittedAt: dailyReports.submittedAt }).from(dailyReports)
    .where(and(eq(dailyReports.staffId, staffId), eq(dailyReports.day, day)));
  // With no report left it is worked out when it is read, like for any day without one.
  if (left.length && attendanceFor(day, left, times, now)) await recordAttendance(db, staffId, day, times, now);
  else await db.delete(attendance).where(and(eq(attendance.staffId, staffId), eq(attendance.day, day)));
}

export type DayReport = {
  /** null: not sent. */
  id: string | null; slot: Slot; status: ReportStatus; text: string; submittedAt: Date | null; place: string; lat: number | null; lng: number | null; accuracyM: number | null;
  clientIds: string[]; clients: string[]; photos: FileRef[];
  /** Empty for anyone but the writer, the CEO and Admin. */
  note: string;
  /** Only CEO, COO and Admin receive this. */
  flag: { distanceKm: string; usualPlace: string; reason: string } | null;
};
export type DayRow = {
  staff: { id: string; name: string; departmentId: string | null; department: string | null };
  day: string;
  reports: DayReport[];
  attendance: { status: AttendanceStatus; reason: string; verifiedBy: string | null } | null;
};

/** Whose rows this person may read, as a condition on the staff table. */
export const staffScope = (viewer: Viewer) => (seesEveryone(viewer.role) ? undefined
  : or(eq(staff.id, viewer.id), viewer.role === 'manager' && viewer.departmentId
    ? eq(staff.departmentId, viewer.departmentId) : undefined));

/** The one place that reads reports. What comes back depends on the viewer's role, never on what the screen asks for. */
export async function loadDays(
  db: Db, viewer: Viewer, q: { from: string; to: string; staffId?: string; departmentId?: string }, now: Date,
): Promise<DayRow[]> {
  const today = localTime(now).day;
  const to = q.to < today ? q.to : today;
  const times = await getSettings(db);
  const people = await db.select({
    id: staff.id, name: staff.name, role: staff.role, active: staff.active, createdAt: staff.createdAt, departmentId: staff.departmentId, department: departments.name,
  }).from(staff).leftJoin(departments, eq(departments.id, staff.departmentId)).where(and(
    staffScope(viewer), q.staffId ? eq(staff.id, q.staffId) : undefined, q.departmentId ? eq(staff.departmentId, q.departmentId) : undefined,
  )).orderBy(asc(staff.name));
  if (!people.length || to < q.from) return [];

  const ids = people.map((p) => p.id);
  const [reports, marks] = await Promise.all([
    db.select().from(dailyReports)
      .where(and(oneOf(dailyReports.staffId, ids), gte(dailyReports.day, q.from), lte(dailyReports.day, to))),
    db.select({
      staffId: attendance.staffId, day: attendance.day, status: attendance.status, reason: attendance.reason, verifiedBy: staff.name,
    }).from(attendance).leftJoin(staff, eq(staff.id, attendance.verifiedBy))
      .where(and(oneOf(attendance.staffId, ids), gte(attendance.day, q.from), lte(attendance.day, to))),
  ]);
  const [photos, names] = await Promise.all([filesOf(db, 'report', reports.map((r) => r.id)), clientNames(db)]);
  const reportAt = new Map(reports.map((r) => [`${r.staffId} ${r.day} ${r.slot}`, r]));
  const markAt = new Map(marks.map((m) => [`${m.staffId} ${m.day}`, m]));

  const rows: DayRow[] = [];
  for (const day of daysBetween(q.from, to)) {
    for (const p of people) {
      const sent = SLOTS.map((slot) => reportAt.get(`${p.id} ${day} ${slot}`));
      const hasAny = sent.some(Boolean);
      // Nothing counts before go-live or before the person joined.
      if (!hasAny && (day < times.goLive || day < localTime(p.createdAt).day)) continue;
      // Former staff, and CEO/COO/Admin who do not send reports, are not listed as absent.
      // Their own page for today still opens, so they can send one.
      const ownToday = p.id === viewer.id && q.staffId === viewer.id && day === today && sendsReports(p.role);
      if (!hasAny && (!p.active || isTop(p.role)) && !ownToday) continue;
      const mark = markAt.get(`${p.id} ${day}`);
      rows.push({
        staff: { id: p.id, name: p.name, departmentId: p.departmentId, department: p.department },
        day,
        reports: SLOTS.map((slot, i) => {
          const r = sent[i];
          return {
            id: r?.id ?? null, slot, status: reportStatus(slot, day, r?.submittedAt ?? null, times, now),
            text: r?.text ?? '', note: seesReportNote(viewer, p.id) ? r?.note ?? '' : '', submittedAt: r?.submittedAt ?? null, place: r?.place ?? '', lat: r?.lat ?? null, lng: r?.lng ?? null, accuracyM: r?.accuracyM ?? null,
            clientIds: r?.clientIds ?? [], clients: names(r?.clientIds ?? []), photos: r ? photos.get(r.id) ?? [] : [],
            flag: r?.differentLocation && seesLocationFlag(viewer.role)
              ? { distanceKm: ((r.distanceM ?? 0) / 1000).toFixed(1), usualPlace: r.usualPlace ?? '', reason: r.locationReason ?? '' }
              : null,
          };
        }),
        attendance: mark ? { status: mark.status, reason: mark.reason, verifiedBy: mark.verifiedBy }
          : hasAny ? null : withVerifier(attendanceFor(day, [], times, now)),
      });
    }
  }
  return rows;
}
const withVerifier = (a: ReturnType<typeof attendanceFor>) => a && { ...a, verifiedBy: null };

async function person(db: Db, id: string) {
  const [p] = await db.select({ id: staff.id, departmentId: staff.departmentId }).from(staff).where(eq(staff.id, id));
  return p ?? null;
}

/** Confirms the status as it stands. It never changes it. */
export async function verifyAttendance(db: Db, viewer: Viewer, staffId: string, day: string, now: Date): Promise<{ ok: true } | Fail> {
  if (!canVerify(viewer, staffId)) return { ok: false, error: 'You cannot verify this attendance.' };
  const [row] = await loadDays(db, viewer, { from: day, to: day, staffId }, now);
  if (!row?.attendance) return { ok: false, error: 'There is no attendance to verify yet.' };
  const { status, reason } = row.attendance;
  const done = { verifiedBy: viewer.id, verifiedAt: now };
  const saved = await db.insert(attendance).values({ staffId, day, status, reason, ...done })
    // Only if the status is still the one the reviewer was shown.
    .onConflictDoUpdate({ target: [attendance.staffId, attendance.day], set: done, setWhere: eq(attendance.status, status) })
    .returning({ day: attendance.day });
  return saved.length ? { ok: true } : { ok: false, error: 'The attendance just changed. Look at it again.' };
}

export async function addComment(db: Db, viewer: Viewer, staffId: string, day: string, text: string, now: Date): Promise<{ ok: true } | Fail> {
  if (!canUseComments(viewer, staffId) || !(await person(db, staffId))) return { ok: false, error: 'You cannot comment here.' };
  await db.insert(attendanceComments).values({ staffId, day, authorId: viewer.id, text, createdAt: now });
  return { ok: true };
}

/** null: this viewer may not see the comments. */
export async function loadComments(db: Db, viewer: Viewer, staffId: string, day: string) {
  if (!canUseComments(viewer, staffId)) return null;
  return db.select({ id: attendanceComments.id, text: attendanceComments.text, at: attendanceComments.createdAt, author: staff.name })
    .from(attendanceComments).innerJoin(staff, eq(staff.id, attendanceComments.authorId))
    .where(and(eq(attendanceComments.staffId, staffId), eq(attendanceComments.day, day)))
    .orderBy(asc(attendanceComments.createdAt));
}

export async function mayOpen(db: Db, viewer: Viewer, staffId: string): Promise<boolean> {
  const p = await person(db, staffId);
  return p !== null && seesTeam(viewer.role) && canSee(viewer, p);
}

export async function saveSettings(db: Db, viewer: Viewer, times: Times): Promise<{ ok: true } | Fail> {
  if (!isTop(viewer.role)) return { ok: false, error: 'You are not allowed to do this.' };
  const { attendanceCutoff: a, morningCloses: m, afternoonDeadline: f, closingDeadline: c, closingCloses: k, lateGrace: g } = times;
  if (!(a <= m && m <= f && a < f && f <= c && c + g <= k && k < 1440)) {
    return { ok: false, error: 'The times must follow each other: morning on time, morning closes, afternoon, closing on time (with the late grace), closing closes, all before midnight.' };
  }
  await db.update(settings).set(times);
  return { ok: true };
}
