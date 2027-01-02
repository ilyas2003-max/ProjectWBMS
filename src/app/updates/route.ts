import { getDb } from '@/db/index.ts';
import { getViewer } from '@/server/session.ts';
import { notices } from '@/server/updates.ts';

/** Read four times a minute by components/notices.tsx. */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 403 });
  return Response.json(await notices(await getDb(), viewer, new Date()), { headers: { 'Cache-Control': 'no-store' } });
}
