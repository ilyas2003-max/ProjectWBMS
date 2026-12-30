import { MapPin } from 'lucide-react';
import { SLOT_NAME } from '@/lib/rules.ts';
import { formatTime } from '@/lib/time.ts';
import type { DayReport } from '@/server/reports.ts';
import { ReportPill } from './status.tsx';

/** The three reports of a day side by side, so they line up from one row to the next. */
export function SlotGrid({ reports }: { reports: DayReport[] }) {
  return (
    <span className="grid grid-cols-3 gap-2">
      {reports.map((r) => (
        <span key={r.slot} className="min-w-0 text-xs">
          <span className="mb-1 block text-gray-600">{SLOT_NAME[r.slot]}</span>
          <span className="flex items-center gap-1"><ReportPill status={r.status} />{r.flag && <MapPin className="size-4 shrink-0 text-red-600" role="img" aria-label="Different location" />}</span>
          <span className="mt-1 block text-[11px] text-gray-500 tabular-nums">{r.submittedAt ? formatTime(r.submittedAt) : '—'}</span>
        </span>
      ))}
    </span>
  );
}
