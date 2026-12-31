'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import type { Client, ClientChoice } from '@/server/clients.ts';

/** Picks known clients or adds a new one with its phone number. Fills the fields clientIds, newClient and newClientPhone, or tells onChange. */
export function ClientPicker({ clients, multiple = false, initial = [], onChange, label = 'Client', note = '(optional)', empty = 'Select client' }: {
  clients: Client[]; multiple?: boolean; initial?: string[]; onChange?: (c: ClientChoice) => void; label?: string; note?: string; empty?: string;
}) {
  const [ids, setIds] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const set = (nextIds: string[], name: string, phone = newPhone) => {
    setIds(nextIds); setNewName(name); setNewPhone(phone); onChange?.({ ids: nextIds, newName: name, newPhone: phone });
  };
  const pick = (v: string) => {
    if (v === 'new') { setAdding(true); if (!multiple) set([], newName); return; }
    if (!multiple) { setAdding(false); set(v ? [v] : [], ''); } else if (v) set([...ids, v], newName);
  };
  return (
    <div>
      <label><span className="label">{label} {note && <span className="text-gray-500">{note}</span>}</span>
        <select className="input hint" value={multiple ? '' : adding ? 'new' : ids[0] ?? ''} onChange={(e) => pick(e.target.value)}>
          <option value="">{multiple && ids.length ? 'Add another client' : empty}</option>
          {clients.filter((c) => !multiple || !ids.includes(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="new">+ New client</option>
        </select></label>
      {ids.map((id) => <input key={id} type="hidden" name="clientIds" value={id} />)}
      {multiple && (
        <ul className="mt-1.5 flex flex-wrap gap-1.5 empty:hidden">
          {ids.map((id) => {
            const name = clients.find((c) => c.id === id)?.name ?? 'Client';
            return (
              <li key={id} className="flex items-center rounded-full bg-gray-100 pl-3 text-xs">{name}
                <button type="button" className="p-2" aria-label={`Remove ${name}`} onClick={() => set(ids.filter((x) => x !== id), newName)}><X className="size-3.5" aria-hidden /></button></li>
            );
          })}
        </ul>
      )}
      {adding && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input className="input" name="newClient" aria-label="New client name" placeholder="New client name" maxLength={100} value={newName} onChange={(e) => set(ids, e.target.value)} />
          <input className="input" name="newClientPhone" type="tel" inputMode="tel" autoComplete="off" aria-label="New client phone number" placeholder="Phone number" maxLength={20}
            pattern="[+\d\s\-]{10,20}" title="10-digit phone number" value={newPhone} onChange={(e) => set(ids, newName, e.target.value)} />
        </div>
      )}
    </div>
  );
}
