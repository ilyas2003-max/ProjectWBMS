import { formatRange, MAX_DAYS, PRESETS, readFilter, type ListFilter } from '@/server/filter.ts';
import { DateSelect } from './date-select.tsx';

/** The date filter of one list. first: what the list shows when no dates are chosen. */
export function ListDates({ name, label, first, dates, today }: { name: string; label: string; first: string; dates: ListFilter | null; today: string }) {
  const { from, to } = dates ?? readFilter({}, today);
  const options: [string, string][] = [['', first], ...Object.entries(PRESETS).filter(([, text]) => text !== first)];
  return (
    <>
      <DateSelect name={name} label={label} options={options} on={dates?.preset ?? ''} from={from} to={to} max={today} />
      {dates && <p className="-mt-1 mb-3 text-xs text-gray-600">{formatRange(dates)}{dates.cut && ` (at most ${MAX_DAYS} days)`}</p>}
    </>
  );
}
