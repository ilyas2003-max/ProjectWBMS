import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { z } from 'zod';
import { DayDetail } from '@/components/day-detail.tsx';
import { getDb } from '@/db/index.ts';
import { isDay, localTime } from '@/lib/time.ts';
import { mayOpen } from '@/server/reports.ts';
import { requireViewer } from '@/server/session.ts';

export const metadata: Metadata = { title: 'Day detail' };

export default async function DayDetailPage({ params, searchParams }: PageProps<'/team/[staffId]'>) {
  const viewer = await requireViewer();
  const { staffId } = await params;
  const { day: asked } = await searchParams;
  const day = isDay(asked) ? asked : localTime(new Date()).day;
  if (!z.uuid().safeParse(staffId).success || !(await mayOpen(await getDb(), viewer, staffId))) notFound();
  return (
    <div className="card p-4 sm:p-5">
      <DayDetail viewer={viewer} staffId={staffId} day={day} />
    </div>
  );
}
