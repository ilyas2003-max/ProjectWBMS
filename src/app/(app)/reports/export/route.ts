import type { NextRequest } from 'next/server';
import { getDb } from '@/db/index.ts';
import { seesTeam } from '@/lib/roles.ts';
import { localTime } from '@/lib/time.ts';
import { toExcel } from '@/server/excel.ts';
import { describeFilter, readFilter } from '@/server/filter.ts';
import { getViewer } from '@/server/session.ts';
import { clientsFor, loadReport, REPORT_TABS, tablesFor } from '@/server/summary.ts';

export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer || !seesTeam(viewer.role)) return new Response('Not found', { status: 404 });
  const db = await getDb();
  const now = new Date();
  const f = readFilter(Object.fromEntries(req.nextUrl.searchParams), localTime(now).day);
  const full = req.nextUrl.searchParams.get('full') === '1';
  const tabs = full ? REPORT_TABS : [f.tab];
  const [data, title, clients] = await Promise.all([loadReport(db, viewer, f, now), describeFilter(db, viewer, f), clientsFor(db, ...tabs)]);
  // full=1: every tab in one file, one sheet each.
  const tables = tabs.flatMap((t) => tablesFor(data, t, clients));
  if (!tables.length) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(await toExcel(tables, title)), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="DWMS ${full ? 'full report' : f.tab} ${f.from} to ${f.to}.xlsx"`, 'Cache-Control': 'no-store',
    },
  });
}
