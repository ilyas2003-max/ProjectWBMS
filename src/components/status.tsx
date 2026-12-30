import type { ReportStatus } from '@/lib/rules.ts';

const pill = 'inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap';
const REPORT = {
  on_time: ['On time', 'bg-blue-100 text-blue-800'], late: ['Late', 'bg-red-100 text-red-800'],
  missed: ['Missed', 'bg-gray-200 text-gray-700'], waiting: ['Waiting', 'bg-gray-100 text-gray-600'],
} as const;

export function ReportPill({ status, time }: { status: ReportStatus; time?: string }) {
  const [name, look] = REPORT[status];
  return <span className={`${pill} ${look}`}>{name}{time ? ` · ${time}` : ''}</span>;
}
