import { z } from 'zod';
import { getDb } from '@/db/index.ts';
import { readFile, SHOWN } from '@/server/files.ts';
import { getViewer } from '@/server/session.ts';

/** "bytes=0-1" of a file: Safari and iPhones play sound only when it is sent in the parts they ask for. null: send all of it. */
function part(range: string | null, size: number): [from: number, to: number] | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
  if (!m || (!m[1] && !m[2])) return null;
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  return from <= to ? [from, to] : null;
}

export async function GET(req: Request, ctx: RouteContext<'/files/[id]'>) {
  const viewer = await getViewer();
  const id = z.uuid().safeParse((await ctx.params).id).data;
  const f = viewer && id ? await readFile(await getDb(), viewer, id) : null;
  if (!f) return new Response('Not found', { status: 404 });
  const show = SHOWN.test(f.mime);
  const size = f.data.length;
  const some = f.mime.startsWith('audio/') ? part(req.headers.get('range'), size) : null;
  return new Response(new Uint8Array(some ? f.data.slice(some[0], some[1] + 1) : f.data), {
    status: some ? 206 : 200,
    headers: {
      ...(f.mime.startsWith('audio/') ? { 'Accept-Ranges': 'bytes' } : {}), ...(some ? { 'Content-Range': `bytes ${some[0]}-${some[1]}/${size}` } : {}),
      // Uploaded content never runs as a page of this site.
      'Content-Type': show ? f.mime : 'application/octet-stream', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${show ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name).replace(/'/g, '%27')}`,
      // Not kept by the browser: on a shared phone the next person must not find it after a logout.
      'Cache-Control': 'no-store',
      ...(f.mime === 'application/pdf' ? {} : { 'Content-Security-Policy': "default-src 'none'; sandbox" }),
    },
  });
}
