import { formatMinutes, localTime } from './time.ts';

export const SLOTS = ['morning', 'afternoon', 'closing'] as const;
export type Slot = (typeof SLOTS)[number];
export const SLOT_NAME: Record<Slot, string> = { morning: 'Morning', afternoon: 'Afternoon', closing: 'Closing' };

export type Times = {
  attendanceCutoff: number; morningCloses: number; afternoonDeadline: number; closingDeadline: number; closingCloses: number;
  lateGrace: number;
};
export type AttendanceStatus = 'full' | 'half' | 'absent';
export type ReportStatus = 'on_time' | 'late' | 'missed' | 'waiting';

/** A report sent at or after this minute is late. The morning report's limit is the attendance time, without grace. */
export function onTimeLimit(slot: Slot, t: Times): number {
  return { morning: t.attendanceCutoff, afternoon: t.afternoonDeadline + t.lateGrace, closing: t.closingDeadline + t.lateGrace }[slot];
}

/** From this minute a first report is refused. Until then a missing one is still awaited. The afternoon report has none:
 * it counts as missed from its on-time limit, but is accepted late until midnight. */
export const closesAt = (slot: Slot, t: Times): number | null => ({ morning: t.morningCloses, afternoon: null, closing: t.closingCloses })[slot];

/** Worked out when it is shown, never stored. */
export function reportStatus(slot: Slot, day: string, submittedAt: Date | null, t: Times, now: Date): ReportStatus {
  if (submittedAt) {
    const s = localTime(submittedAt);
    return s.day === day && s.minutes < onTimeLimit(slot, t) ? 'on_time' : 'late';
  }
  const n = localTime(now);
  if (n.day !== day) return n.day > day ? 'missed' : 'waiting';
  // Morning and closing can still come in, late, until they close.
  const over = closesAt(slot, t) ?? onTimeLimit(slot, t);
  return n.minutes >= over ? 'missed' : 'waiting';
}

export function isClosed(slot: Slot, t: Times, now: Date): boolean {
  const end = closesAt(slot, t);
  return end !== null && localTime(now).minutes >= end;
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
