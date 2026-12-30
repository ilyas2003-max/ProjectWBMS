import { describe, expect, it } from 'vitest';
import { distanceM, usualPlace } from '../src/lib/geo.ts';
import { normalPhone } from '../src/lib/pin.ts';
import { attendanceFor, isClosed, reportStatus, type Slot } from '../src/lib/rules.ts';
import { daysBetween, formatMinutes, isDay, localTime } from '../src/lib/time.ts';
import { splitTask } from '../src/lib/work.ts';

const T = { attendanceCutoff: 600, morningDeadline: 780, afternoonDeadline: 1080, closingDeadline: 1320, lateGrace: 0 };
const DAY = '2026-12-30';
const ist = (hm: string, day = DAY) => new Date(`${day}T${hm}+05:30`);
const sent = (...x: [Slot, string][]) => x.map(([slot, hm]) => ({ slot, submittedAt: ist(hm) }));

describe('time', () => {
  it('uses the company day, not UTC', () => {
    expect(localTime(new Date('2026-12-29T18:30:00Z'))).toEqual({ day: DAY, minutes: 0 });
    expect(localTime(new Date('2026-12-29T18:29:59Z'))).toEqual({ day: '2026-12-29', minutes: 1439 });
  });
  it('formats and checks', () => {
    expect([0, 600, 720, 1320].map(formatMinutes)).toEqual(['12:00 AM', '10:00 AM', '12:00 PM', '10:00 PM']);
    expect(isDay('2026-02-30')).toBe(false);
    expect(daysBetween('2026-12-30', '2027-01-01')).toEqual(['2027-01-01', '2026-12-31', '2026-12-30']);
  });
});

describe('attendance', () => {
  const at = (r: ReturnType<typeof sent>, now = '23:00') => attendanceFor(DAY, r, T, ist(now))?.status ?? null;
  it('follows the flowchart', () => {
    expect(at(sent(['morning', '09:59:59']))).toBe('half');
    expect(at(sent(['morning', '09:00'], ['afternoon', '17:00']))).toBe('half');
    expect(at(sent(['morning', '09:00'], ['afternoon', '17:00'], ['closing', '21:00']))).toBe('full');
  });
  it('is absent at exactly 10:00, even with all three reports', () => {
    expect(at(sent(['morning', '10:00'], ['afternoon', '17:00'], ['closing', '21:00']))).toBe('absent');
  });
  it('without a morning report: undecided before 10:00, absent after', () => {
    expect(at([], '09:59')).toBeNull();
    expect(at([], '10:00')).toBe('absent');
    expect(at(sent(['afternoon', '17:00'], ['closing', '21:00']))).toBe('absent');
  });
});

describe('report status', () => {
  const s = (slot: Slot, hm: string | null, now = '23:00') => reportStatus(slot, DAY, hm ? ist(hm) : null, T, ist(now));
  it('on time, late, missed, waiting', () => {
    expect(s('morning', '09:59')).toBe('on_time');
    expect(s('morning', '10:00')).toBe('late');
    expect(s('morning', null, '12:59')).toBe('waiting');
    expect(s('morning', null, '13:00')).toBe('missed');
    expect(s('afternoon', '17:59')).toBe('on_time');
    expect(s('afternoon', '18:00')).toBe('late');
    expect(s('closing', null, '21:59')).toBe('waiting');
    expect(s('closing', null, '22:00')).toBe('missed');
  });
  it('gives grace to afternoon and closing, not to the morning', () => {
    const g = { ...T, lateGrace: 15 };
    expect(reportStatus('afternoon', DAY, ist('18:14'), g, ist('23:00'))).toBe('on_time');
    expect(reportStatus('afternoon', DAY, ist('18:15'), g, ist('23:00'))).toBe('late');
    expect(reportStatus('morning', DAY, ist('10:00'), g, ist('23:00'))).toBe('late');
  });
  it('closes only the morning report, at 1 PM', () => {
    expect(isClosed('morning', T, ist('12:59'))).toBe(false);
    expect(isClosed('morning', T, ist('13:00'))).toBe(true);
    expect(isClosed('closing', T, ist('23:59'))).toBe(false);
  });
});

describe('location', () => {
  const office = { lat: 10.9760, lng: 76.2254 };
  const near = { lat: 10.9800, lng: 76.2254 };
  const calicut = { lat: 11.2588, lng: 75.7804 };
  it('measures distance', () => {
    expect(distanceM(office, near)).toBeGreaterThan(400);
    expect(distanceM(office, near)).toBeLessThan(500);
    expect(distanceM(office, calicut) / 1000).toBeCloseTo(57.9, 0);
  });
  it('needs two reports near each other', () => {
    expect(usualPlace([])).toBeNull();
    expect(usualPlace([office])).toBeNull();
    expect(usualPlace([office, calicut])).toBeNull();
    expect(usualPlace([calicut, office, near])).toBe(office);
  });
});

it('normalises phone numbers', () => {
  expect(['+91 94460 12345', '09446012345', '9446012345', '9146012345'].map(normalPhone))
    .toEqual(['9446012345', '9446012345', '9446012345', '9146012345']);
  expect(normalPhone('12345')).toBeNull();
});

describe('splitTask', () => {
  it('uses the first line as the title and the rest as details', () => {
    expect(splitTask('  Call client\n\nShare the pin.\nConfirm time ')).toEqual({ title: 'Call client', details: 'Share the pin.\nConfirm time' });
    expect(splitTask('One line')).toEqual({ title: 'One line', details: '' });
  });
  it('keeps all of a very long first line', () => {
    const long = 'word '.repeat(100).trim();
    const t = splitTask(long);
    expect(t.title.length).toBeLessThanOrEqual(300);
    expect(t.details).toBe(long);
  });
});
