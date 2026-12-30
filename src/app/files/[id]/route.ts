import { z } from 'zod';
import { getDb } from '@/db/index.ts';
import { readFile, SHOWN } from '@/server/files.ts';
import { getViewer } from '@/server/session.ts';

export async function GET(_req: Request, ctx: RouteContext<'/files/[id]'>) {
  const viewer = await getViewer();
  const id = z.uuid().safeParse((await ctx.params).id).data;
  const f = viewer && id ? await readFile(await getDb(), viewer, id) : null;
  if (!f) return new Response('Not found', { status: 404 });
  const show = SHOWN.test(f.mime);
  return new Response(new Uint8Array(f.data), {
    headers: {
      // Uploaded content never runs as a page of this site.
      'Content-Type': show ? f.mime : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${show ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/'/g, '%27')}`,
      // Not kept by the browser: on a shared phone the next person must not find it after a logout.
      'Cache-Control': 'no-store',
      ...(f.mime === 'application/pdf' ? {} : { 'Content-Security-Policy': "default-src 'none'; sandbox" }),
    },
  });
}
