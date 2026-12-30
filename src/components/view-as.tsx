'use client';

import { viewAsAction } from '@/app/actions.ts';
import { ROLE_NAME, type Viewer } from '@/lib/roles.ts';

export function ViewAs({ people, current }: { people: Viewer[]; current: string }) {
  return (
    <form action={viewAsAction} className="flex">
      <label className="text-xs text-gray-600"><span className="sr-only sm:not-sr-only">View as </span>
        <select key={current} name="id" defaultValue={current} onChange={(e) => e.currentTarget.form?.requestSubmit()} className="max-w-32 rounded-md border border-gray-300 bg-white px-1.5 py-0.5 sm:max-w-60 text-xs text-black">
          {people.map((p) => <option key={p.id} value={p.id}>{p.name} ({ROLE_NAME[p.role]})</option>)}
        </select>
      </label>
    </form>
  );
}
