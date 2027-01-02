'use client';

import { useActionState, useState } from 'react';
import { ROLE_NAME, type Role } from '@/lib/roles.ts';
import { loginAction } from '../actions.ts';

export type DemoLogin = { name: string; phone: string; role: Role; pin: string };

export function LoginForm({ demo = [] }: { demo?: DemoLogin[] }) {
  const [state, action, pending] = useActionState(loginAction, null);
  const [phone, setPhone] = useState(''); // kept after a wrong PIN
  const [pin, setPin] = useState('');
  return (
    <>
    <form action={action} className="space-y-4">
      <label className="block"><span className="label">Phone number</span>
        <input className="input" name="phone" type="tel" autoComplete="username" required value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <label className="block"><span className="label">4-digit PIN</span>
        <input className="input tracking-[0.5em]" name="pin" type="password" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="current-password" required title="4 digits" value={pin} onChange={(e) => setPin(e.target.value)} /></label>
      {state?.error && <p role="alert" className="text-sm font-medium text-red-600">{state.error}</p>}
      <button className="btn w-full" disabled={pending}>{pending ? 'Checking…' : 'Log in'}</button>
    </form>
    {demo.length > 0 && (
      <section aria-label="Login credentials" className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-3">
        <h2 className="text-sm font-bold">Login credentials</h2>
        <p className="mb-2 text-[11px] text-amber-900">Shown on this computer only, never online. Tap one to fill it in.</p>
        <ul className="divide-y divide-amber-200 text-sm">{demo.map((d) => (
          <li key={d.phone}><button type="button" onClick={() => { setPhone(d.phone); setPin(d.pin); }}
            className="flex w-full items-center justify-between gap-x-2 py-1.5 text-left hover:underline max-sm:min-h-11 max-sm:flex-wrap">
            <span className="min-w-0"><b className="font-semibold">{ROLE_NAME[d.role]}</b> <span className="text-gray-600">· {d.name}</span></span>
            <span className="shrink-0 font-mono text-xs">{d.phone} · PIN {d.pin}</span>
          </button></li>
        ))}</ul>
      </section>
    )}
    </>
  );
}
