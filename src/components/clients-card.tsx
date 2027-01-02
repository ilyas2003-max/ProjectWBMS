import type { Db } from '@/db/client.ts';
import { listClients } from '@/server/clients.ts';
import { ClientUpload } from './client-upload.tsx';

/** For staff without the Clients tab: adding clients from Excel, and the names of all clients. */
export async function ClientsCard({ db }: { db: Db }) {
  const clients = await listClients(db);
  return (
    <div className="card divide-y divide-gray-200 overflow-hidden">
      <ClientUpload />
      <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">All clients ({clients.length})</span></summary><div className="px-3 pb-3">
        {!clients.length && <p className="text-sm text-gray-700">None yet.</p>}
        <ul className="divide-y divide-gray-100 text-sm">{clients.map((c) => (
          <li key={c.id} className="py-2 wrap-anywhere">{c.name}</li>
        ))}</ul></div></details>
    </div>
  );
}
