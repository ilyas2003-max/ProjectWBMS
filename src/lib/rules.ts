import { formatMinutes, localTime } from './time.ts';

export const SLOTS = ['morning', 'afternoon', 'closing'] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_NAME: Record<Slot, string> = { morning: 'Morning', afternoon: 'Afternoon', closing: 'Closing' };

export type Times = {
  attendanceCutoff: number; morningDeadline: number; afternoonDeadline: number; closingDeadline: number;
  lateGrace: number;
};
export type AttendanceStatus = 'full' | 'half' | 'absent';
export type ReportStatus = 'on_time' | 'late' | 'missed' | 'waiting';

/** A report sent at or after this minute is late. The morning report's limit is the attendance time, without grace. */
export function onTimeLimit(slot: Slot, t: Times): number {
  return { morning: t.attendanceCutoff, afternoon: t.afternoonDeadline + t.lateGrace, closing: t.closingDeadline + t.lateGrace }[slot];
}

/** Worked out when it is shown, never stored. */
export function reportStatus(slot: Slot, day: string, submittedAt: Date | null, t: Times, now: Date): ReportStatus {
  if (submittedAt) {
    const s = localTime(submittedAt);
    return s.day === day && s.minutes < onTimeLimit(slot, t) ? 'on_time' : 'late';
  }
  const n = localTime(now);
  if (n.day !== day) return n.day > day ? 'missed' : 'waiting';
  // The morning report can still come in, late, until its own deadline.
  const over = slot === 'morning' ? t.morningDeadline : onTimeLimit(slot, t);
  return n.minutes >= over ? 'missed' : 'waiting';
}

/** Only a first morning report is ever refused; afternoon and closing are accepted late until midnight. */
export function isClosed(slot: Slot, t: Times, now: Date): boolean {
  return slot === 'morning' && localTime(now).minutes >= t.morningDeadline;
}

/** null: too early to say (no morning report yet, and there is still time to send it). */
export function attendanceFor(
  day: string, reports: { slot: Slot; submittedAt: Date }[], t: Times, now: Date,
): { status: AttendanceStatus; reason: string } | null {
  const cutoff = formatMinutes(t.attendanceCutoff);
  const morning = reports.find((r) => r.slot === 'morning');
  if (!morning) {
    const n = localTime(now);
    if (n.day < day || (n.day === day && n.minutes < t.attendanceCutoff)) return null;
    return { status: 'absent', reason: `No morning report before ${cutoff}` };
  }
  if (reportStatus('morning', day, morning.submittedAt, t, now) !== 'on_time') {
    return { status: 'absent', reason: `Morning report at or after ${cutoff}` };
  }
  return {
    status: reports.length >= SLOTS.length ? 'full' : 'half',
    reason: `Morning report before ${cutoff} · ${reports.length} of ${SLOTS.length} reports`,
  };
}
