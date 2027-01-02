'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { codeOf, COMMON_COUNTRIES, OTHER_COUNTRIES } from '@/lib/countries.ts';
import type { Client, ClientChoice } from '@/server/clients.ts';

/** Picks known clients or adds a new one with its phone number. Fills the fields clientIds, newClient and newClientPhone, or tells onChange. */
export function ClientPicker({ clients, multiple = false, initial = [], onChange, label = 'Client', note = '(optional)', empty = 'Select client' }: {
  clients: Client[]; multiple?: boolean; initial?: string[]; onChange?: (c: ClientChoice) => void; label?: string; note?: string; empty?: string;
}) {
  const [ids, setIds] = useState(initial);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [number, setNumber] = useState('');
  const [country, setCountry] = useState('India');
  const code = codeOf(country);
  // A number typed with its own + keeps that code.
  const full = (n: string, c: string) => (!n.trim() || n.trim().startsWith('+') ? n.trim() : `+${c} ${n.trim()}`);
  const set = (nextIds: string[], name: string, n = number, where = country) => {
    setIds(nextIds); setNewName(name); setNumber(n); setCountry(where);
    onChange?.({ ids: nextIds, newName: name, newPhone: full(n, codeOf(where)) });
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
              <li key={id} className="flex items-center max-w-full rounded-full bg-gray-100 pl-3 text-xs"><span className="truncate">{name}</span>
                <button type="button" className="p-3 sm:p-2" aria-label={`Remove ${name}`} onClick={() => set(ids.filter((x) => x !== id), newName)}><X className="size-3.5" aria-hidden /></button></li>
            );
          })}
        </ul>
      )}
      {adding && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <input className="input" name="newClient" aria-label="New client name" placeholder="New client name" maxLength={100} value={newName} onChange={(e) => set(ids, e.target.value)} />
          <div className="flex gap-2">
            <div className="relative w-24 shrink-0">
              {/* The list shows country names; the closed field has room only for the code, which is laid over it. */}
              <select className="input text-transparent" aria-label="Country code" value={country} onChange={(e) => set(ids, newName, number, e.target.value)}>
                {[COMMON_COUNTRIES, OTHER_COUNTRIES].map((list, i) => (
                  <optgroup key={i} label={i ? 'All countries' : 'Common'} className="text-black">
                    {list.map((c) => <option key={c.name} value={c.name} className="text-black">{c.name} (+{c.code})</option>)}
                  </optgroup>
                ))}
              </select>
              <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-base sm:text-sm" aria-hidden>+{code}</span>
            </div>
            <input className="input min-w-0" type="tel" inputMode="tel" autoComplete="off" aria-label="New client phone number" placeholder="Phone number" maxLength={20}
              pattern={code === '91' ? '[+\\d\\s\\-]{10,20}' : '[+\\d\\s\\-]{5,20}'} title={code === '91' ? '10-digit phone number' : 'Phone number without the country code'}
              value={number} onChange={(e) => set(ids, newName, e.target.value)} />
            <input type="hidden" name="newClientPhone" value={full(number, code)} />
          </div>
        </div>
      )}
    </div>
  );
}
