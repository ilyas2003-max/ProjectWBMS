'use client';

import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { decideAdvanceAction, deleteExpenseAction, requestAdvanceAction, saveExpenseAction } from '@/app/actions.ts';
import { ClientPicker } from '@/components/client-picker.tsx';
import { BeforeAfter } from '@/components/file-links.tsx';
import { CameraPicker, FilePicker } from '@/components/files.tsx';
import { FormError } from '@/components/form-bits.tsx';
import { useSend } from '@/components/use-send.ts';
import { ADVANCE_KIND_NAME, ADVANCE_KINDS, CATEGORIES, CATEGORY_NAME, EXPENSE_TYPE_NAME, EXPENSE_TYPES, type FileRef } from '@/lib/work.ts';

type Named = { id: string; name: string };
type Expense = {
  id: string; category: (typeof CATEGORIES)[number]; type: (typeof EXPENSE_TYPES)[number]; amount: string; money: string;
  details: string; clientId: string | null; label: string; billId: string | null;
  before: FileRef | null; after: FileRef | null;
};

export function ExpenseForm({ clients, expense, onDone }: { clients: Named[]; expense?: Expense; onDone?: () => void }) {
  const [round, setRound] = useState(0);
  const [category, setCategory] = useState<string>(expense?.category ?? '');
  const { onSubmit, pending, error } = useSend();
  const saved = () => { setRound(round + 1); setCategory(''); onDone?.(); };
  return (
    <form key={round} onSubmit={onSubmit(saveExpenseAction, saved)} className="grid grid-cols-2 gap-2.5">
      <input type="hidden" name="id" value={expense?.id ?? ''} />
      <label><span className="label">Amount (₹)</span><input className="input" name="amount" inputMode="decimal" placeholder="0.00" required defaultValue={expense?.amount} /></label>
      <div><span className="label">{expense?.billId ? 'Replace bill' : 'Upload Bill'}</span><FilePicker name="billId" label="Choose file" accept="image/*,application/pdf" look="input flex items-center gap-1.5 text-left whitespace-nowrap text-gray-600" /></div>
      <label><span className="label">Category related <span className="text-red-500" aria-hidden>*</span></span>
        <select className="input hint" name="category" required value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="" disabled>Select</option>{CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_NAME[c]}</option>)}</select></label>
      <label><span className="label">Type <span className="text-red-500" aria-hidden>*</span></span>
        <select className="input hint" name="type" required defaultValue={expense?.type ?? ''}>
          <option value="" disabled>Select</option>{EXPENSE_TYPES.map((t) => <option key={t} value={t}>{EXPENSE_TYPE_NAME[t]}</option>)}</select></label>
      {category === 'client' && <div className="col-span-2"><ClientPicker clients={clients} note="" initial={expense?.clientId ? [expense.clientId] : []} /></div>}
      <div className="self-end"><span className="label">{expense?.before ? 'Replace before photo' : 'Before photo'} <span className="text-gray-500">(optional)</span></span><CameraPicker single name="beforeId" label="Take photo" look="input flex items-center gap-1.5 overflow-hidden text-left whitespace-nowrap text-gray-600" /></div>
      <div className="self-end"><span className="label">{expense?.after ? 'Replace after photo' : 'After photo'} <span className="text-gray-500">(optional)</span></span><CameraPicker single name="afterId" label="Take photo" look="input flex items-center gap-1.5 overflow-hidden text-left whitespace-nowrap text-gray-600" /></div>
      <label className="col-span-2"><span className="label">Details</span><input className="input" name="details" maxLength={500} required placeholder="Enter expense details..." defaultValue={expense?.details} /></label>
      <button className="btn col-span-2" disabled={pending}>{pending ? 'Saving…' : expense ? 'Save changes' : 'Submit'}</button>
      <div className="col-span-2 empty:hidden"><FormError text={error} /></div>
    </form>
  );
}

export function ExpenseItem({ expense: e, clients, mayDelete, locked }: {
  expense: Expense; clients: Named[]; mayDelete: boolean; /** Not from today: only shown. */ locked: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const { send, pending, error } = useSend();
  return (
    <li className="px-3 py-2.5 text-sm">
      <div className="flex items-center gap-x-3 gap-y-1.5 max-sm:flex-wrap">
        <span className="min-w-0 flex-1 wrap-anywhere max-sm:basis-full"><span className="block text-[11px] font-semibold text-gray-500">{e.label}</span><span className="break-words">{e.details}</span></span>
        <span className="font-semibold tabular-nums max-sm:flex-1">{e.money}</span>
        {e.billId ? <a className="tap text-xs underline" href={`/files/${e.billId}`} target="_blank" rel="noreferrer">Bill</a> : <span className="text-[11px] text-gray-500">No bill</span>}
        {!locked && <button aria-label={`${mayDelete ? 'Edit or delete' : 'Edit'} ${e.details}`} aria-expanded={editing} className="-m-3 p-3 text-gray-500 sm:-m-1 sm:p-2 hover:text-black" onClick={() => setEditing(!editing)}><Pencil className="size-4" aria-hidden /></button>}
      </div>
      <BeforeAfter before={e.before} after={e.after} />
      {editing && (
        <div className="mt-2 border-t border-gray-100 pt-3"><ExpenseForm expense={e} clients={clients} onDone={() => setEditing(false)} />
          {mayDelete && <button className="tap mt-3 py-1 text-xs font-semibold text-red-600 underline" disabled={pending} onClick={() => { if (confirm('Delete this expense?')) send(() => deleteExpenseAction(e.id)); }}>Delete expense</button>}
          <FormError text={error} /></div>
      )}
    </li>
  );
}

export function AdvanceForm() {
  const [round, setRound] = useState(0);
  const { onSubmit, pending, error } = useSend();
  return (
    <form key={round} onSubmit={onSubmit(requestAdvanceAction, () => setRound(round + 1))} className="space-y-2.5">
      <fieldset className="flex gap-1.5"><legend className="sr-only">Advance type</legend>{ADVANCE_KINDS.map((k, i) => (
        <label key={k} className="flex-1 cursor-pointer rounded-xl flex min-h-11 items-center justify-center border border-gray-300 text-center text-sm sm:min-h-10 font-semibold text-gray-600 has-checked:border-black has-checked:bg-black has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600"><input type="radio" name="kind" value={k} defaultChecked={i === 0} className="sr-only" />{ADVANCE_KIND_NAME[k]}</label>
      ))}</fieldset>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2.5">
        <label><span className="label">Amount (₹)</span><input className="input" name="amount" inputMode="decimal" required placeholder="0.00" /></label>
        <label><span className="label">Purpose</span><input className="input" name="reason" maxLength={500} required placeholder="Why you need it" /></label>
      </div>
      <button className="btn w-full" disabled={pending}>{pending ? 'Sending…' : 'Request advance'}</button>
      <FormError text={error} />
    </form>
  );
}

export function Decide({ id }: { id: string }) {
  const { send, pending, error } = useSend();
  return (
    <><div className="mt-2 flex gap-2">
      <button className="btn-light flex-1" disabled={pending} onClick={() => send(() => decideAdvanceAction(id, false))}>Reject</button>
      <button className="btn flex-1" disabled={pending} onClick={() => send(() => decideAdvanceAction(id, true))}>Approve</button>
    </div><FormError text={error} /></>
  );
}
