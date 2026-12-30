'use client';

import { Check, ChevronDown, Image as ImageIcon, SendHorizontal } from 'lucide-react';
import { useState } from 'react';
import { addNoteAction, createTaskAction, deleteTaskAction, taskStatusAction } from '@/app/actions.ts';
import { ClientPicker } from '@/components/client-picker.tsx';
import { FilePicker, VoiceRecorder } from '@/components/files.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { FormError } from '@/components/form-bits.tsx';
import { useSend } from '@/components/use-send.ts';
import { PRIORITIES, PRIORITY_NAME, splitTask, TASK_STATUS_NAME, TASK_STATUSES, type TaskStatus } from '@/lib/work.ts';

type Named = { id: string; name: string };
const CIRCLE = { high: 'bg-red-600', medium: 'bg-blue-600', low: 'bg-gray-400' };

const createFromText = (f: FormData) => {
  const { title, details } = splitTask(String(f.get('text') ?? ''));
  f.set('title', title);
  f.set('details', details);
  return createTaskAction(f);
};

/** children: the tasks this person gave to others, shown under the form. */
export function NewTask({ people, departments, clients, voice, today, children }: {
  people: Named[]; departments: Named[]; clients: Named[]; voice: boolean; today: string; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageTitle title="Tasks"><button className="btn-light w-full border-black sm:w-auto" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide assign a new task' : 'Assign a new task'}</button></PageTitle>
      {open && (
        <section className="card mb-5 p-4">
          <h2 className="mb-3 text-lg font-bold">Assign a New Task</h2>
          <TaskForm {...{ people, departments, clients, voice, today }} />
          <hr className="my-4 border-gray-200" />
          <h2 className="section-title mb-2">Last Tasks</h2>
          {children}
        </section>
      )}
    </>
  );
}

function TaskForm({ people, departments, clients, voice, today }: { people: Named[]; departments: Named[]; clients: Named[]; voice: boolean; today: string }) {
  const [round, setRound] = useState(0);
  const [due, setDue] = useState(false);
  const { onSubmit, pending, error } = useSend();
  return (
    <form key={round} onSubmit={onSubmit(createFromText, () => { setRound(round + 1); setDue(false); })} className="space-y-3">
      <div className="flex items-stretch gap-2.5">
        <textarea className="input min-w-0 flex-1 resize-none" name="text" rows={4} maxLength={5000} required aria-label="Task details" placeholder="Enter task details..." />
        <fieldset className="flex flex-col items-center justify-between py-0.5"><legend className="sr-only">Priority</legend>
          {PRIORITIES.map((p) => (
            <label key={p} title={`${PRIORITY_NAME[p]} priority`} className="cursor-pointer">
              <input type="radio" name="priority" value={p} defaultChecked={p === 'medium'} aria-label={`${PRIORITY_NAME[p]} priority`} className="peer sr-only" />
              <span className={`block size-7 rounded-full ring-black ring-offset-2 peer-checked:ring-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-blue-600 ${CIRCLE[p]}`} />
            </label>
          ))}
        </fieldset>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <select className="input hint w-auto min-w-0 flex-1" name="target" required defaultValue="" aria-label="Assign person"><option value="" disabled>Assign Person</option>
          <option value="everyone">Everyone</option>
          <optgroup label="Departments">{departments.map((d) => <option key={d.id} value={`department:${d.id}`}>{d.name}</option>)}</optgroup>
          <optgroup label="People">{people.map((p) => <option key={p.id} value={`person:${p.id}`}>{p.name}</option>)}</optgroup>
        </select>
        <span className="mx-1 h-9 w-px bg-gray-300" />
        <FilePicker name="fileIds" label="Attach a file" multiple iconOnly />
        <FilePicker name="fileIds" label="Attach photos from gallery" accept="image/*" multiple iconOnly Icon={ImageIcon} />
        {voice && <VoiceRecorder name="voiceId" />}
      </div>
      <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-[1fr_12.5rem_auto]">
        <ClientPicker clients={clients} multiple />
        <label className="min-w-0"><span className="label">Reminder date &amp; time</span><input className="input px-2 text-xs sm:text-sm" type="datetime-local" name="remindAt" min={`${today}T00:00`} /></label>
        <button className="btn col-span-2 sm:col-span-1 sm:mt-6" disabled={pending}>{pending ? 'Saving…' : 'Submit'}</button>
      </div>
      {due ? <label className="block"><span className="label">Due date</span><input className="input" type="date" name="dueDay" min={today} autoFocus /></label>
        : <p className="text-center"><button type="button" className="px-2 py-1 text-xs text-gray-500 underline" onClick={() => setDue(true)}>+ Due date</button></p>}
      <FormError text={error} />
    </form>
  );
}

/** The square on the right of a task: done or not. The other statuses are in StatusSelect. */
export function DoneBox({ id, title, done, disabled }: { id: string; title: string; done: boolean; disabled: boolean }) {
  const { send, pending, error } = useSend();
  return (
    <div className="shrink-0 text-right">
      <button aria-label={`Mark ${done ? 'pending' : 'completed'}: ${title}`} disabled={disabled || pending} className="-m-2 p-2 disabled:opacity-50"
        onClick={() => send(() => taskStatusAction(id, done ? 'pending' : 'completed'))}>
        <span className={`flex size-6 items-center justify-center rounded-md border-2 ${done ? 'border-black bg-black text-white' : 'border-gray-300 bg-white'}`}>{done && <Check className="size-4" strokeWidth={3} aria-hidden />}</span>
      </button>
      <FormError text={error} />
    </div>
  );
}

/** Two lines of a task's details; a tap shows the rest. */
export function Details({ text }: { text: string }) {
  const [all, setAll] = useState(false);
  return <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className={`mt-0.5 block w-full text-left text-xs break-words whitespace-pre-wrap text-gray-600 ${all ? '' : 'line-clamp-2'}`}>{text}</button>;
}

const LOOK: Record<TaskStatus, string> = {
  pending: 'bg-gray-100', in_progress: 'bg-blue-100 text-blue-800', completed: 'bg-green-100 text-green-800', blocked: 'bg-red-100 text-red-800',
};
export function StatusSelect({ id, status, disabled }: { id: string; status: TaskStatus; disabled: boolean }) {
  const { send, pending, error } = useSend();
  return (
    <div className="shrink-0">
      <select aria-label="Status" className={`chevron rounded-full bg-[length:0.75rem] bg-[position:right_0.6rem_center] py-1 pr-7 pl-2.5 text-[11px] font-semibold ${LOOK[status]}`} defaultValue={status} disabled={disabled || pending}
        onChange={(e) => { const next = e.target.value; send(() => taskStatusAction(id, next)); }}>
        {TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_NAME[s]}</option>)}
      </select>
      <FormError text={error} />
    </div>
  );
}

export function NoteForm({ id, people }: { id: string; people: Named[] }) {
  const { onSubmit, pending, error } = useSend();
  const [round, setRound] = useState(0);
  const [picking, setPicking] = useState(false);
  /** null: everyone who can see the task. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  const toggle = (p: string) => setChosen((c) => (c?.includes(p) ? c.filter((x) => x !== p) : [...(c ?? []), p]));
  const row = 'flex items-center gap-2 py-1 text-sm';
  return (
    <form key={round} onSubmit={onSubmit(addNoteAction, () => { setRound(round + 1); setChosen(null); setPicking(false); })} className="mt-1.5">
      <input type="hidden" name="id" value={id} />
      {chosen && <input type="hidden" name="private" value="on" />}
      {chosen?.map((p) => <input key={p} type="hidden" name="visibleTo" value={p} />)}
      <button type="button" aria-expanded={picking} onClick={() => setPicking(!picking)} className="flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2.5 py-1 text-[11px] font-semibold">
        Visible to: {!chosen ? 'Everyone' : chosen.length ? people.filter((p) => chosen.includes(p.id)).map((p) => p.name).join(', ') : 'Only me'}<ChevronDown className="size-3 shrink-0" aria-hidden />
      </button>
      {picking && (
        <div className="mt-1.5 max-h-44 overflow-y-auto rounded-xl border border-gray-200 bg-white px-3 py-1.5">
          <label className={row}><input type="checkbox" className="size-4 accent-black" checked={!chosen} onChange={(e) => setChosen(e.target.checked ? null : [])} />Everyone</label>
          {people.map((p) => <label key={p.id} className={row}><input type="checkbox" className="size-4 accent-black" checked={chosen?.includes(p.id) ?? false} onChange={() => toggle(p.id)} />{p.name}</label>)}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <textarea className="input min-w-0 flex-1 resize-none" name="text" rows={1} maxLength={2000} required aria-label="Note" placeholder="Comment…" />
        <FilePicker name="fileIds" label="Attach a file to the note" multiple iconOnly />
        <button className="btn size-11 shrink-0 px-0 sm:size-10" aria-label="Save note" disabled={pending}><SendHorizontal className="size-4" aria-hidden /></button>
      </div>
      <FormError text={error} />
    </form>
  );
}

export function DeleteTask({ id }: { id: string }) {
  const { send, pending, error } = useSend();
  return (
    <><button className="mt-2 block py-1 text-xs font-semibold text-red-600 underline" disabled={pending}
      onClick={() => { if (confirm('Delete this task and its notes for everyone?')) send(() => deleteTaskAction(id)); }}>Delete task</button><FormError text={error} /></>
  );
}
