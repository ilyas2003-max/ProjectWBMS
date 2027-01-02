import type { Db } from '@/db/client.ts';
import { deletesAnything, type Viewer } from '@/lib/roles.ts';
import { listClients } from '@/server/clients.ts';
import { ClientUpload } from './client-upload.tsx';
import { DeleteButton } from './delete-button.tsx';

/** Adding clients from Excel, and the whole client list. */
export async function ClientsCard({ db, viewer }: { db: Db; viewer: Viewer }) {
  const clients = await listClients(db);
  return (
    <div className="card divide-y divide-gray-200 overflow-hidden">
      <ClientUpload />
      <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">All clients ({clients.length})</span></summary><div className="px-3 pb-3">
        {!clients.length && <p className="text-sm text-gray-700">None yet.</p>}
        <ul className="divide-y divide-gray-100 text-sm">{clients.map((c) => (
          <li key={c.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 wrap-anywhere">{c.name}</span>{deletesAnything(viewer.role) && <DeleteButton kind="client" id={c.id} name={c.name} />}</li>
        ))}</ul></div></details>
    </div>
  );
}
