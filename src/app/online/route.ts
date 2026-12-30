import { getDb } from '@/db/index.ts';
import { markOnline } from '@/server/activity.ts';
import { getViewer } from '@/server/session.ts';

/** Sent every minute by an open page (see components/heartbeat.tsx). */
export async function POST() {
  const viewer = await getViewer();
  if (!viewer) return new Response(null, { status: 401 });
  await markOnline(await getDb(), viewer.id, new Date());
  return new Response(null, { status: 204 });
}
