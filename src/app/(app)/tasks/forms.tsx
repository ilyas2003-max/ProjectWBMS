'use client';

import { Check, ChevronDown, SendHorizontal } from 'lucide-react';
import { useState } from 'react';
import { addNoteAction, createTaskAction, deleteTaskAction, taskStatusAction } from '@/app/actions.ts';
import { ClientPicker } from '@/components/client-picker.tsx';
import { CameraPicker, FilePicker, VoiceRecorder } from '@/components/files.tsx';
import { PageTitle } from '@/components/page-title.tsx';
import { FormError } from '@/components/form-bits.tsx';
import { useSend } from '@/components/use-send.ts';
import { ROLE_NAME, ROLES, type Role } from '@/lib/roles.ts';
import { PRIORITY_NAME, splitTask, TASK_STATUS_NAME, TASK_STATUSES, type TaskStatus } from '@/lib/work.ts';
import { formatDay } from '@/lib/time.ts';
import type { Workload } from '@/server/tasks.ts';

type Named = { id: string; name: string };
type Person = Named & { role: Role; departmentId: string | null };
/** Low is no longer offered. Older tasks keep it. */
const CIRCLES = [['high', 'bg-red-600'], ['medium', 'bg-blue-600']] as const;

const createFromText = (f: FormData) => {
  const { title, details } = splitTask(String(f.get('text') ?? ''));
  f.set('title', title);
  f.set('details', details);
  return createTaskAction(f);
};

/** children: the tasks this person gave to others, shown under the form. */
export function NewTask({ people, departments, clients, loads, voice, today, children }: {
  people: Person[]; loads: Workload[]; departments: Named[]; clients: Named[]; voice: boolean; today: string; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageTitle title="Tasks"><button className="btn-light w-full border-black sm:w-auto" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide assign a new task' : 'Assign a new task'}</button></PageTitle>
      {open && (
        <section className="card mb-5 p-4">
          <h2 className="mb-3 text-lg font-bold">Assign a New Task</h2>
          <TaskForm {...{ people, departments, clients, loads, voice, today }} />
          <hr className="my-4 border-gray-200" />
          <h2 className="section-title mb-2">Last Tasks</h2>
          {children}
        </section>
      )}
    </>
  );
}

function TaskForm({ people, departments, clients, loads, voice, today }: { people: Person[]; loads: Workload[]; departments: Named[]; clients: Named[]; voice: boolean; today: string }) {
  const [round, setRound] = useState(0);
  const [due, setDue] = useState(false);
  const [spoken, setSpoken] = useState(false);
  const { onSubmit, pending, error } = useSend();
  return (
    <form key={round} onSubmit={onSubmit(createFromText, () => { setRound(round + 1); setDue(false); setSpoken(false); })} className="space-y-3">
      <div className="flex items-stretch gap-2.5">
        <textarea className="input min-w-0 flex-1 resize-none" name="text" rows={4} maxLength={5000} required={!spoken} aria-label="Task details" placeholder={spoken ? 'Voice note added. You can also write something.' : voice ? 'Enter task details, or record a voice note...' : 'Enter task details...'} />
        <fieldset className="flex flex-col items-center justify-center gap-4 py-0.5"><legend className="sr-only">Priority</legend>
          {CIRCLES.map(([p, color]) => (
            <label key={p} title={`${PRIORITY_NAME[p]} priority`} className="-m-1 cursor-pointer p-1 max-sm:-mx-2 max-sm:px-2">
              <input type="radio" name="priority" value={p} defaultChecked={p === 'medium'} aria-label={`${PRIORITY_NAME[p]} priority`} className="peer sr-only" />
              <span className={`block size-7 rounded-full ring-black ring-offset-2 peer-checked:ring-2 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4 peer-focus-visible:outline-blue-600 ${color}`} />
            </label>
          ))}
        </fieldset>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <ManyTargets people={people} departments={departments} loads={loads} />
        <span className="mx-1 h-9 w-px bg-gray-300 max-sm:hidden" />
        <FilePicker name="fileIds" label="Attach a file" multiple iconOnly />
        <CameraPicker name="fileIds" label="Take a photo with the camera" iconOnly />
        {voice && <VoiceRecorder name="voiceId" onChange={(l) => setSpoken(l.length > 0)} />}
      </div>
      <div className="grid items-start gap-2.5 sm:grid-cols-[1fr_12.5rem_auto] sm:gap-2">
        <ClientPicker clients={clients} multiple />
        <label className="min-w-0"><span className="label">Reminder date &amp; time</span><input className="input sm:px-2" type="datetime-local" name="remindAt" min={`${today}T00:00`} /></label>
        <button className="btn sm:mt-6" disabled={pending}>{pending ? 'Saving…' : 'Submit'}</button>
      </div>
      {due ? <label className="block"><span className="label">Due date</span><input className="input" type="date" name="dueDay" min={today} autoFocus /></label>
        : <p className="text-center"><button type="button" className="tap px-2 py-1 text-xs text-gray-500 underline" onClick={() => setDue(true)}>+ Due date</button></p>}
      <FormError text={error} />
    </form>
  );
}

/** Any mix of roles, departments and people, or everyone. A role stands for the people who have it now. */
function ManyTargets({ people, departments, loads }: { people: Person[]; departments: Named[]; loads: Workload[] }) {
  const [open, setOpen] = useState(false);
  const [everyone, setEveryone] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);
  const toggle = (v: string) => setChosen((c) => (c.includes(v) ? c.filter((x) => x !== v) : [...c, v]));
  const roles = ROLES.filter((r) => people.some((p) => p.role === r));
  const ofRole = (r: Role) => people.filter((p) => p.role === r).map((p) => `person:${p.id}`);
  const hasRole = (r: Role) => ofRole(r).every((v) => chosen.includes(v));
  const toggleRole = (r: Role) => {
    const vs = ofRole(r);
    setChosen((c) => (hasRole(r) ? c.filter((x) => !vs.includes(x)) : [...new Set([...c, ...vs])]));
  };
  const names = [...departments.filter((d) => chosen.includes(`department:${d.id}`)).map((d) => d.name),
    ...people.filter((p) => chosen.includes(`person:${p.id}`)).map((p) => p.name)];
  const sent = everyone ? ['everyone'] : chosen;
  const selected = new Set(people.filter((p) => everyone || chosen.includes(`person:${p.id}`) || (p.departmentId && chosen.includes(`department:${p.departmentId}`))).map((p) => p.id));
  const row = 'tick';
  const head = 'pt-2 text-[11px] font-semibold tracking-wide text-gray-500 uppercase';
  return (
    <>
    <div className="relative min-w-0 flex-1 max-sm:basis-full">
      {sent.map((v) => <input key={v} type="hidden" name="target" value={v} />)}
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`input flex w-full items-center justify-between gap-1 text-left ${sent.length ? '' : 'text-gray-500'}`}>
        <span className="truncate">{everyone ? 'Everyone' : names.length ? names.join(', ') : 'Assign People'}</span><ChevronDown className="size-4 shrink-0" aria-hidden />
      </button>
      {open && (
        <div className="absolute top-full left-0 z-10 mt-1 max-h-80 w-[min(20rem,calc(100vw-4.1rem))] overflow-y-auto overscroll-contain rounded-xl border border-gray-200 bg-white px-3 pt-1.5 shadow-lg">
          <label className={row}><input type="checkbox" checked={everyone} onChange={(e) => setEveryone(e.target.checked)} />Everyone</label>
          <fieldset disabled={everyone} className="disabled:opacity-50">
            {roles.length > 0 && <><legend className="sr-only">Roles, departments and people</legend><p className={head}>Roles</p>
              {roles.map((r) => <label key={r} className={row}><input type="checkbox" checked={hasRole(r)} onChange={() => toggleRole(r)} />{ROLE_NAME[r]}</label>)}</>}
            {departments.length > 0 && <p className={head}>Departments</p>}
            {departments.map((d) => <label key={d.id} className={row}><input type="checkbox" checked={chosen.includes(`department:${d.id}`)} onChange={() => toggle(`department:${d.id}`)} />{d.name}</label>)}
            <p className={head}>People</p>
            {people.map((p) => <label key={p.id} className={row}><input type="checkbox" checked={chosen.includes(`person:${p.id}`)} onChange={() => toggle(`person:${p.id}`)} />{p.name} <span className="text-xs text-gray-400">{ROLE_NAME[p.role]}</span></label>)}
          </fieldset>
          <div className="sticky bottom-0 bg-white py-2"><button type="button" className="btn w-full" onClick={() => setOpen(false)}>Done</button></div>
        </div>
      )}
    </div>
    <TaskOverview loads={loads.filter((w) => selected.has(w.id))} />
    </>
  );
}

/** What the chosen people already have to do, on a line of its own below the row it is in. */
function TaskOverview({ loads }: { loads: Workload[] }) {
  if (!loads.length) return null;
  return (
    <section aria-label="Task overview" className="order-last mt-2 basis-full rounded-xl border border-gray-200 bg-gray-50 px-3 py-2">
      <h3 className="text-xs font-bold">Task overview</h3>
      <ul className="max-h-72 divide-y divide-gray-200 overflow-y-auto">
        {loads.map((w) => (
          <li key={w.id} className="py-2 text-xs">
            <details open={loads.length === 1}>
              <summary className="cursor-pointer"><b className="font-semibold">{w.name}</b>
                <span className="text-gray-600"> · {w.open ? `${w.open} open` : 'No open tasks'}{w.overdue > 0 && <b className="font-semibold text-red-600"> · {w.overdue} overdue</b>} · {w.completedToday} completed today</span></summary>
              <ul className="mt-1 space-y-1 border-l-2 border-gray-200 pl-2.5">
                {w.tasks.map((t) => (
                  <li key={t.id} className="flex justify-between gap-3"><span className="min-w-0 wrap-anywhere">{t.title}{t.dueDay && <span className={t.overdue ? 'text-red-600' : 'text-gray-500'}> · due {formatDay(t.dueDay)}</span>}
                    {t.completedBy.length > 0 && <span className="block text-[11px] text-green-700">Completed by {t.completedBy.join(', ')}</span>}</span>
                    <span className={`h-fit shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${LOOK[t.status]}`}>{TASK_STATUS_NAME[t.status]}</span></li>
                ))}
                {w.hidden > 0 && <li className="text-gray-500">{w.hidden} {w.tasks.length > 0 && 'more '}{w.hidden === 1 ? 'task' : 'tasks'} you cannot open</li>}
                {!w.tasks.length && !w.hidden && <li className="text-gray-500">Nothing waiting.</li>}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** all: how many people it is changed for, 0 for only your own status. */
const sure = (all: number, next: TaskStatus) => all < 2 || confirm(`Set this task to "${TASK_STATUS_NAME[next]}" for all ${all} people?`);

/** The square on the right of a task: done or not. The other statuses are in StatusSelect. */
export function DoneBox({ id, title, done, disabled, all }: { id: string; title: string; done: boolean; disabled: boolean; all: number }) {
  const { send, pending, error } = useSend();
  return (
    <div className="shrink-0 text-right">
      <button aria-label={`Mark ${done ? 'pending' : 'completed'}: ${title}`} disabled={disabled || pending} className="-m-2.5 p-2.5 disabled:opacity-50"
        onClick={() => { const next = done ? 'pending' : 'completed'; if (sure(all, next)) send(() => taskStatusAction(id, next, all > 0)); }}>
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
export function StatusSelect({ id, status, disabled, all }: { id: string; status: TaskStatus; disabled: boolean; all: number }) {
  const { send, pending, error } = useSend();
  return (
    <div className="shrink-0">
      <select aria-label="Status" className={`chevron rounded-full bg-[length:0.75rem] bg-[position:right_0.6rem_center] py-1 pr-7 pl-2.5 text-[11px] font-semibold max-sm:min-h-10 max-sm:pl-3.5 max-sm:text-base ${LOOK[status]}`} defaultValue={status} disabled={disabled || pending}
        onChange={(e) => {
          const next = e.target.value as TaskStatus;
          if (sure(all, next)) send(() => taskStatusAction(id, next, all > 0));
          else e.target.value = status;
        }}>
        {TASK_STATUSES.map((s) => <option key={s} value={s}>{TASK_STATUS_NAME[s]}</option>)}
      </select>
      <FormError text={error} />
    </div>
  );
}

export function NoteForm({ id, people, voice }: { id: string; people: Named[]; voice: boolean }) {
  const { onSubmit, pending, error } = useSend();
  const [round, setRound] = useState(0);
  const [spoken, setSpoken] = useState(false);
  const [picking, setPicking] = useState(false);
  /** null: everyone who can see the task. */
  const [chosen, setChosen] = useState<string[] | null>(null);
  const toggle = (p: string) => setChosen((c) => (c?.includes(p) ? c.filter((x) => x !== p) : [...(c ?? []), p]));
  const row = 'tick';
  return (
    <form key={round} onSubmit={onSubmit(addNoteAction, () => { setRound(round + 1); setChosen(null); setPicking(false); setSpoken(false); })} className="mt-1.5">
      <input type="hidden" name="id" value={id} />
      {chosen && <input type="hidden" name="private" value="on" />}
      {chosen?.map((p) => <input key={p} type="hidden" name="visibleTo" value={p} />)}
      <button type="button" aria-expanded={picking} onClick={() => setPicking(!picking)} className="flex min-h-10 max-w-full items-center gap-1 rounded-full border border-gray-300 bg-white px-3 py-1 text-xs font-semibold sm:min-h-0 sm:px-2.5 sm:text-[11px]">
        <span className="truncate">Visible to: {!chosen ? 'Everyone' : chosen.length ? people.filter((p) => chosen.includes(p.id)).map((p) => p.name).join(', ') : 'Only me'}</span><ChevronDown className="size-3 shrink-0" aria-hidden />
      </button>
      {picking && (
        <div className="mt-1.5 max-h-60 overflow-y-auto overscroll-contain sm:max-h-44 rounded-xl border border-gray-200 bg-white px-3 py-1.5">
          <label className={row}><input type="checkbox" checked={!chosen} onChange={(e) => setChosen(e.target.checked ? null : [])} />Everyone</label>
          {people.map((p) => <label key={p.id} className={row}><input type="checkbox" checked={chosen?.includes(p.id) ?? false} onChange={() => toggle(p.id)} />{p.name}</label>)}
        </div>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <textarea className="input min-w-0 flex-1 resize-none" name="text" rows={1} maxLength={2000} required={!spoken} aria-label="Note" placeholder={spoken ? 'Voice note added' : 'Comment…'} />
        <FilePicker name="fileIds" label="Attach a file to the note" multiple iconOnly />
        {voice && <VoiceRecorder name="fileIds" onChange={(l) => setSpoken(l.length > 0)} />}
        <button className="btn size-11 shrink-0 px-0 sm:size-10" aria-label="Save note" disabled={pending}><SendHorizontal className="size-4" aria-hidden /></button>
      </div>
      <FormError text={error} />
    </form>
  );
}

export function DeleteTask({ id }: { id: string }) {
  const { send, pending, error } = useSend();
  return (
    <><button className="tap mt-3 block py-1 text-xs font-semibold text-red-600 underline" disabled={pending}
      onClick={() => { if (confirm('Delete this task and its notes for everyone?')) send(() => deleteTaskAction(id)); }}>Delete task</button><FormError text={error} /></>
  );
}
