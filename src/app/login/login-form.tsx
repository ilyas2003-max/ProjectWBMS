'use client';

import { useActionState, useState } from 'react';
import { loginAction } from '../actions.ts';

export function LoginForm() {
  const [state, action, pending] = useActionState(loginAction, null);
  const [phone, setPhone] = useState(''); // kept after a wrong PIN
  return (
    <form action={action} className="space-y-4">
      <label className="block"><span className="label">Phone number</span>
        <input className="input" name="phone" type="tel" autoComplete="username" required value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
      <label className="block"><span className="label">4-digit PIN</span>
        <input className="input tracking-[0.5em]" name="pin" type="password" inputMode="numeric" pattern="\d{4}" maxLength={4} autoComplete="current-password" required title="4 digits" /></label>
      {state?.error && <p role="alert" className="text-sm font-medium text-red-600">{state.error}</p>}
      <button className="btn w-full" disabled={pending}>{pending ? 'Checking…' : 'Log in'}</button>
    </form>
  );
}
