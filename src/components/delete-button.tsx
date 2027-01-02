'use client';

import { useEffect, useRef, useState } from 'react';
import { deleteAction } from '@/app/actions.ts';
import { FormError } from './form-bits.tsx';
import { useSend } from './use-send.ts';

const TEXT = {
  person: ['Delete the account of', 'The account and its login history are deleted for good. An account that already has records cannot be deleted.'],
  personAll: ['Delete the account of', 'Everything this person sent is deleted too: reports, expenses, advances, messages and photos, and the tasks they gave to others or that were only for them. This cannot be undone. To keep the records, untick "Can log in" instead.'],
  department: ['Delete the department', 'It disappears from every list, and the people in it stay without a department. Older tasks still show its name.'],
  report: ['Delete', 'The report, its note, photos and files are deleted for good, and the attendance of that day is worked out again.'],
  task: ['Delete the task', 'The task, its notes and its files are deleted for good, for everyone.'],
  note: ['Delete the message', 'It is deleted for good, with its files.'],
  expense: ['Delete the expense', 'It is deleted for good, with its bill and photos.'],
  advance: ['Delete the advance', 'It is deleted for good.'],
  client: ['Delete the client', 'Reports, tasks and expenses for this client stay, without the client name.'],
} as const;

/** Asks first. Who may delete what is checked again on the server. all: the CEO, who also deletes an account with its records. */
export function DeleteButton({ kind, id, name, all = false, label = 'Delete' }: {
  kind: Exclude<keyof typeof TEXT, 'personAll'>; id: string; name: string; all?: boolean; label?: string;
}) {
  const { send, pending, error } = useSend();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (open) ref.current?.showModal(); }, [open]);
  const [start, note] = TEXT[kind === 'person' && all ? 'personAll' : kind];
  const title = `${start} ${name.length > 80 ? `${name.slice(0, 79)}…` : name}?`;
  return (
    <>
      <button type="button" className="tap py-1 text-xs font-semibold text-red-600 underline" aria-label={`Delete ${name}`} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <dialog ref={ref} aria-label={title} onCancel={(e) => { if (pending) e.preventDefault(); }} onClose={() => setOpen(false)}
          className="m-auto w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl p-5 text-left font-normal whitespace-normal text-black shadow-xl backdrop:bg-black/50">
          <h2 className="text-base font-bold wrap-anywhere">{title}</h2>
          <p className="mt-2 text-sm text-gray-700">{note}</p>
          <FormError text={error} />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" autoFocus className="btn-light" disabled={pending} onClick={() => ref.current?.close()}>Cancel</button>
            <button type="button" className="btn bg-red-600 hover:bg-red-700 disabled:hover:bg-red-600" disabled={pending} onClick={() => send(() => deleteAction(kind, id), () => ref.current?.close())}>{pending ? 'Deleting…' : 'Yes, delete'}</button>
          </div>
        </dialog>
      )}
    </>
  );
}
