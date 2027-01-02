'use client';

import { useActionState } from 'react';
import { changePinAction } from '@/app/actions.ts';
import { FormError } from '@/components/form-bits.tsx';

export function PinForm() {
  const [state, action, pending] = useActionState(changePinAction, null);
  const pin = { className: 'input', type: 'password', inputMode: 'numeric', pattern: '\\d{4}', maxLength: 4, required: true, title: '4 digits' } as const;
  return (
    <details className="fold card mt-6 overflow-hidden">
      <summary className="text-sm font-semibold"><span className="flex-1">Change my PIN</span></summary>
      <form action={action} className="grid grid-cols-2 gap-3 px-3 pt-1 pb-3">
        <label><span className="label">Current PIN</span><input {...pin} name="current" autoComplete="current-password" /></label>
        <label><span className="label">New PIN</span><input {...pin} name="next" autoComplete="new-password" /></label>
        <button className="btn col-span-2" disabled={pending}>{pending ? 'Saving…' : 'Save new PIN'}</button>
      </form>
      <div className="px-3 pb-3 empty:hidden"><FormError text={state?.error} /></div>
      {state?.ok && <p role="status" className="px-3 pb-3 text-sm text-green-800">Your PIN is changed. Your other devices must log in again.</p>}
    </details>
  );
}
