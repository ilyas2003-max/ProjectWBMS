'use client';

import { Bell, CircleCheck } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { seenCompletedAction, seenUpdatesAction } from '@/app/actions.ts';
import { formatDay, formatTime, localTime } from '@/lib/time.ts';
import { TASK_STATUS_NAME, type TaskStatus } from '@/lib/work.ts';
import type { Completed, Notices as Data, TaskUpdate } from '@/server/updates.ts';
import { useSend } from './use-send.ts';

const COLOR: Record<TaskStatus, string> = { pending: 'text-gray-700', in_progress: 'text-blue-700', completed: 'text-green-700', blocked: 'text-red-600' };
const when = (at: string, today: string) => {
  const d = new Date(at);
  const { day } = localTime(d);
  return day === today ? formatTime(d) : `${formatDay(day)}, ${formatTime(d)}`;
};
function Line({ u }: { u: TaskUpdate }) {
  return <><b className="font-semibold">{u.who}</b>: {u.task} → <b className={`font-semibold ${COLOR[u.status]}`}>{TASK_STATUS_NAME[u.status]}</b>{u.forAll && ' for everyone'}</>;
}

/** In the header: the bell of the CEO and Admin, and for everyone the message that a task they gave is completed (for the CEO any task). Looks for new ones by itself. */
export function Notices({ initial, today }: { initial: Data; today: string }) {
  /** What was fetched since the page last sent a list; a newer page wins. */
  const [fetched, setFetched] = useState({ after: initial, data: initial });
  const { updates, completed } = fetched.after === initial ? fetched.data : initial;
  useEffect(() => {
    let on = true;
    const look = async () => {
      if (document.visibilityState !== 'visible') return;
      const res = await fetch('/updates').catch(() => null);
      const next = res?.ok ? await res.json().catch(() => null) as Data | null : null;
      if (on && next) setFetched({ after: initial, data: next });
    };
    const timer = setInterval(look, 15_000);
    document.addEventListener('visibilitychange', look);
    return () => { on = false; clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [initial]);
  return <>{updates && <UpdatesButton list={updates} today={today} />}<CompletedMessage list={completed} today={today} /></>;
}

/** Who changed the status of a task. The list opens under the header. */
function UpdatesButton({ list, today }: { list: TaskUpdate[]; today: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const { send, pending, error } = useSend();
  const fresh = list.filter((u) => u.isNew).length;
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div ref={box} className="shrink-0">
      <button ref={button} type="button" aria-expanded={open} aria-label={`Task updates, ${fresh ? `${fresh} new` : 'none new'}`} onClick={() => setOpen(!open)}
        className={`relative flex size-10 items-center justify-center rounded-xl border hover:border-black ${open ? 'border-black bg-gray-100' : 'border-gray-300'}`}>
        <Bell className="size-5" aria-hidden />
        {fresh > 0 && <span aria-hidden className="absolute -top-1.5 -right-1.5 min-w-5 rounded-full bg-red-600 px-1 text-center text-[11px] leading-5 font-bold text-white">{fresh}</span>}
      </button>
      <span role="status" className="sr-only">{fresh > 0 && `${fresh} new task ${fresh === 1 ? 'update' : 'updates'}`}</span>
      {open && (
        <section aria-label="Task updates" className="absolute inset-x-3 top-full z-30 mt-1 rounded-2xl border border-gray-200 bg-white text-xs shadow-xl sm:left-auto sm:w-96">
          <div className="flex items-center justify-between gap-3 px-4 py-3"><h2 className="text-sm font-bold">Task updates</h2>
            {fresh > 0 && <button type="button" disabled={pending} className="tap py-1 font-semibold underline" onClick={() => send(() => seenUpdatesAction(list[0].at))}>Mark as read</button>}</div>
          {error && <p role="alert" className="px-4 pb-2 font-medium text-red-600">{error}</p>}
          <ul className="max-h-[60dvh] divide-y divide-gray-200 overflow-y-auto overscroll-contain border-t border-gray-200 px-4">
            {!list.length && <li className="py-3 text-gray-600">No task status was changed in the last 7 days.</li>}
            {list.map((u) => (
              <li key={u.id}>
                <Link href={`/reports?tab=tasks&range=custom&from=${u.day}&to=${u.day}`} onClick={() => setOpen(false)} className="flex items-start gap-2 py-2.5 hover:underline">
                  <span className={`mt-1.5 size-1.5 shrink-0 rounded-full ${u.isNew ? 'bg-red-600' : ''}`} aria-hidden />
                  <span className="min-w-0 flex-1 wrap-anywhere"><Line u={u} /></span>
                  <span className="shrink-0 text-gray-500">{when(u.at, today)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

const SHOWN = 4;
/** Stays until OK, but does not stop anyone from typing on. */
function CompletedMessage({ list, today }: { list: Completed[]; today: string }) {
  const { send, pending, error } = useSend();
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 top-20 z-20 flex justify-center">
      {list.length > 0 && (
        <section aria-label="Task completed" className="pointer-events-auto w-full max-w-sm rounded-2xl border border-gray-200 bg-white p-4 text-sm shadow-2xl">
          <h2 className="flex items-center gap-2 font-bold"><CircleCheck className="size-5 shrink-0 text-green-700" aria-hidden />{list.length === 1 ? 'Task completed' : `${list.length} tasks completed`}</h2>
          <ul className="mt-2 space-y-2">
            {list.slice(0, SHOWN).map((c) => <li key={c.id} className="wrap-anywhere"><b className="font-semibold">{c.who}</b> completed “{c.task}”<span className="block text-xs text-gray-500">{c.by && `Assigned by ${c.by} · `}{when(c.at, today)}</span></li>)}
            {list.length > SHOWN && <li className="text-gray-600">and {list.length - SHOWN} more</li>}
          </ul>
          {error && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p>}
          <button type="button" className="btn mt-3 w-full" disabled={pending} onClick={() => send(() => seenCompletedAction(list[0].at))}>OK</button>
        </section>
      )}
    </div>
  );
}
