import { managesStaff } from '@/lib/roles.ts';
import { clientTemplate } from '@/server/excel.ts';
import { getViewer } from '@/server/session.ts';

export async function GET() {
  const viewer = await getViewer();
  if (!viewer || !managesStaff(viewer.role)) return new Response('Not found', { status: 404 });
  return new Response(new Uint8Array(await clientTemplate()), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="DWMS clients.xlsx"', 'Cache-Control': 'no-store',
    },
  });
}
