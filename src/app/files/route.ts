import { getDb } from '@/db/index.ts';
import { MAX_FILE_MB } from '@/lib/work.ts';
import { saveFile } from '@/server/files.ts';
import { getViewer } from '@/server/session.ts';

/** Takes one file from a form and keeps it, unattached, until the form is sent. */
export async function POST(req: Request) {
  const viewer = await getViewer();
  if (!viewer) return Response.json({ ok: false, error: 'Log in again.' }, { status: 401 });
  const tooLarge = Number(req.headers.get('content-length') ?? 0) > (MAX_FILE_MB + 1) * 1024 * 1024;
  if (tooLarge) return Response.json({ ok: false, error: `The file is larger than ${MAX_FILE_MB} MB.` }, { status: 413 });
  const file = await req.formData().then((f) => f.get('file'), () => null);
  if (!(file instanceof File)) return Response.json({ ok: false, error: 'No file was sent.' }, { status: 400 });
  const r = await saveFile(await getDb(), viewer, { name: file.name, mime: file.type, data: new Uint8Array(await file.arrayBuffer()) }, new Date());
  return Response.json(r, { status: r.ok ? 200 : 400 });
}
