'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/** Tasks, reports and expenses are entered for today only, so an earlier day opens in the Overview. */
export function DayPicker({ days }: { days: { day: string; name: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const q = useSearchParams();
  const today = days[0].day;
  const shown = path === '/overview' && q.get('from') === q.get('to') && days.some((d) => d.day === q.get('to')) ? q.get('to')! : today;
  return (
    <select aria-label="Select date" value={shown} onChange={(e) => router.push(`/overview?from=${e.target.value}&to=${e.target.value}`)}
      className="chevron bg-[position:right_center] py-0.5 pr-5 text-right text-sm font-medium max-sm:-mt-2.5 max-sm:pt-3 max-sm:text-base max-sm:leading-6 max-sm:bg-[position:right_bottom_0.4rem]">
      {days.map((d) => <option key={d.day} value={d.day}>{d.name}</option>)}
    </select>
  );
}
