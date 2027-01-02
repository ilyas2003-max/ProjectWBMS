'use client';

import { useActionState, useState } from 'react';
import { addDepartmentAction, savePersonAction, saveSettingsAction, type FormState } from '@/app/actions.ts';
import { FormError } from '@/components/form-bits.tsx';
import { useSend } from '@/components/use-send.ts';
import { ROLE_NAME, type Role } from '@/lib/roles.ts';
import type { Times } from '@/lib/rules.ts';

type Person = { id: string; name: string; phone: string; role: Role; designation: string | null; departmentId: string | null; active: boolean };
type Entered = { state: FormState; form: FormData | null };

export function PersonForm({ person, roles, departments }: { person?: Person; roles: Role[]; departments: { id: string; name: string }[] }) {
  // React clears a form after it is sent. Keep what was typed when it was refused.
  const [{ state, form }, action, pending] = useActionState(async (_: Entered, f: FormData): Promise<Entered> => {
    const s = await savePersonAction(null, f);
    return { state: s, form: s?.ok ? null : f };
  }, { state: null, form: null });
  const was = (k: string, saved: string) => (form ? String(form.get(k) ?? '') : saved);
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={person?.id ?? ''} />
      <label><span className="label">Name</span><input className="input" name="name" required maxLength={100} defaultValue={was('name', person?.name ?? '')} /></label>
      <label><span className="label">Phone</span><input className="input" name="phone" type="tel" required defaultValue={was('phone', person?.phone ?? '')} /></label>
      <label className="sm:col-span-2"><span className="label">Designation</span><input className="input" name="designation" maxLength={100} placeholder="For example Site Engineer" defaultValue={was('designation', person?.designation ?? '')} /></label>
      <label><span className="label">Role</span>
        <select key={was('role', person?.role ?? 'staff')} className="input" name="role" defaultValue={was('role', person?.role ?? 'staff')}>{roles.map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}</select></label>
      <label><span className="label">Department</span>
        <select key={was('departmentId', person?.departmentId ?? '')} className="input" name="departmentId" defaultValue={was('departmentId', person?.departmentId ?? '')}>
          <option value="">None</option>{departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      <label><span className="label">{person ? 'New PIN (empty = keep)' : '4-digit PIN'}</span>
        <input className="input" name="pin" inputMode="numeric" pattern="\d{4}" maxLength={4} title="4 digits" required={!person} autoComplete="off" /></label>
      <label className="flex items-center gap-2 self-end py-2.5 text-sm"><input type="checkbox" name="active" className="size-5" defaultChecked={form ? form.get('active') === 'on' : (person?.active ?? true)} />Can log in</label>
      <button className="btn sm:col-span-2" disabled={pending}>{pending ? 'Saving…' : person ? 'Save changes' : 'Add staff member'}</button>
      <div className="empty:hidden sm:col-span-2"><FormError text={state?.error} />{state?.ok && <p role="status" className="text-sm text-green-800">Saved.</p>}</div>
    </form>
  );
}

export function DepartmentForm() {
  const [state, action, pending] = useActionState(addDepartmentAction, null);
  return (
    <form action={action} className="mt-3">
      <div className="flex gap-2"><input className="input" name="name" required maxLength={60} aria-label="Department name" placeholder="New department" />
        <button className="btn" disabled={pending}>Add</button></div>
      <FormError text={state?.error} />
    </form>
  );
}

const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const TIMES = [['attendanceCutoff', 'Morning report, on time before'], ['morningCloses', 'Morning report closes'], ['afternoonDeadline', 'Afternoon report, on time before'],
  ['closingDeadline', 'Closing report, on time before'], ['closingCloses', 'Closing report closes']] as const;

export function TimesForm({ times }: { times: Times }) {
  const { onSubmit, pending, error } = useSend();
  const [saved, setSaved] = useState(false);
  return (
    <form onSubmit={onSubmit(saveSettingsAction, () => setSaved(true))} onChange={() => setSaved(false)} className="grid gap-3 sm:grid-cols-2">
      {TIMES.map(([name, label]) => <label key={name}><span className="label">{label}</span><input className="input" type="time" name={name} required defaultValue={clock(times[name])} /></label>)}
      <label className="sm:col-span-2"><span className="label">Late grace in minutes (afternoon and closing)</span><input className="input" type="number" name="lateGrace" min={0} max={120} required defaultValue={times.lateGrace} /></label>
      <p className="text-xs text-gray-600 sm:col-span-2">On time, Late and Missed are worked out again for past days too.</p>
      <button className="btn sm:col-span-2" disabled={pending}>{pending ? 'Saving…' : 'Save times'}</button>
      <div className="empty:hidden sm:col-span-2"><FormError text={error} />{saved && <p role="status" className="text-sm text-green-800">Saved.</p>}</div>
    </form>
  );
}
