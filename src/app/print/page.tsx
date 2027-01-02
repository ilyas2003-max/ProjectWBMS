import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DataTable } from '@/components/data-table.tsx';
import { PrintNow } from '@/components/print-now.tsx';
import { getDb } from '@/db/index.ts';
import { seesTeam } from '@/lib/roles.ts';
import { localTime } from '@/lib/time.ts';
import { describeFilter, readFilter } from '@/server/filter.ts';
import { requireViewer } from '@/server/session.ts';
import { buildTables } from '@/server/summary.ts';

/** The browser gives the PDF this name. */
export const metadata: Metadata = { title: 'Report' };

export default async function PrintPage({ searchParams }: PageProps<'/print'>) {
  const viewer = await requireViewer();
  if (!seesTeam(viewer.role)) notFound();
  const db = await getDb();
  const now = new Date();
  const f = readFilter(await searchParams, localTime(now).day);
  const [tables, title] = await Promise.all([buildTables(db, viewer, f.tab, f, now), describeFilter(db, viewer, f)]);
  if (!tables.length) notFound();
  return (
    <main className="p-6 print:p-0">
      <PrintNow />
      {tables.map((t) => <section key={t.name} className="mb-6"><h1 className="text-lg font-bold">DWMS {t.name}</h1><p className="mb-3 text-sm">{title}</p><DataTable table={t} /></section>)}
    </main>
  );
}
