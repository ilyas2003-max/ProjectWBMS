import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { getDb } from '@/db/index.ts';
import { staff } from '@/db/schema.ts';
import { assignsMany, canRecordVoice } from '@/lib/roles.ts';
import { formatDay, formatTime, localTime } from '@/lib/time.ts';
import { FileLinks } from '@/components/file-links.tsx';
import { PRIORITY_NAME } from '@/lib/work.ts';
import { listClients } from '@/server/clients.ts';
import { listDepartments } from '@/server/people.ts';
import { requireViewer } from '@/server/session.ts';
import { listTasks, remindsToday, type TaskTab, type TaskView } from '@/server/tasks.ts';
import { DeleteTask, Details, DoneBox, NewTask, NoteForm, StatusSelect } from './forms.tsx';

export const metadata: Metadata = { title: 'Tasks' };
const TABS: [TaskTab, string][] = [['mine', 'Tasks'], ['top', 'CEO & COO']];
const COLOR = { high: 'text-red-600', medium: 'text-blue-600', low: 'text-black' };

export default async function TasksPage({ searchParams }: PageProps<'/tasks'>) {
  const viewer = await requireViewer();
  const { tab: asked } = await searchParams;
  const tab = TABS.find(([t]) => t === asked)?.[0] ?? 'mine';
  const db = await getDb();
  const now = new Date();
  const { day: today } = localTime(now);
  const [list, given, people, departments, clients] = await Promise.all([
    listTasks(db, viewer, tab, now), listTasks(db, viewer, 'given', now),
    db.select({ id: staff.id, name: staff.name, role: staff.role }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.name)),
    listDepartments(db), listClients(db),
  ]);
  const others = people.filter((p) => p.id !== viewer.id);
  return (
    <>
      <NewTask people={people} departments={departments} clients={clients} voice={canRecordVoice(viewer.role)} many={assignsMany(viewer.role)} today={today}>
        {given.length ? <TaskList list={given} today={today} people={others} /> : <p className="py-3 text-sm text-gray-500">No tasks assigned yet.</p>}
      </NewTask>
      <nav aria-label="Task lists" className="mb-3 flex border-b border-gray-200">
        {TABS.map(([t, name]) => (
          <Link key={t} href={`/tasks?tab=${t}`} aria-current={t === tab ? 'page' : undefined} className={`flex-1 border-b-2 py-2.5 text-center text-sm not-first:border-l not-first:border-l-gray-200 ${t === tab ? 'border-b-black font-bold' : 'border-b-transparent font-medium text-gray-500'}`}>{name}</Link>
        ))}
      </nav>
      {list.length ? <TaskList list={list} today={today} people={others} /> : <p className="card px-3 py-8 text-center text-sm text-gray-600">No open tasks here.</p>}
    </>
  );
}

const when = (d: Date) => `${formatDay(localTime(d).day)}, ${formatTime(d)}`;

function TaskList({ list, today, people }: { list: TaskView[]; today: string; people: { id: string; name: string }[] }) {
  return (
    <ol className="card divide-y divide-gray-200 overflow-hidden">
      {list.map((t, i) => {
        const remind = remindsToday(t, today);
        const done = t.status === 'completed';
        const overdue = t.dueDay !== null && t.dueDay < today && !done;
        return (
          <li key={t.id} className={`px-3 py-3.5 ${remind ? 'bg-amber-50 shadow-[inset_4px_0_0_var(--color-amber-500)]' : ''}`}>
            <div className="flex items-start gap-2">
              <span className="w-6 shrink-0 pt-0.5 text-sm text-gray-500 tabular-nums">{i + 1}.</span>
              <div className="min-w-0 flex-1">
                <p className={`text-[15px] font-semibold break-words ${done ? 'text-green-700 line-through' : COLOR[t.priority]}`}>{t.title}<span className="sr-only"> ({PRIORITY_NAME[t.priority]} priority)</span></p>
                <p className="mt-0.5 text-[11px] text-gray-500">by {t.createdBy} · for {t.target}</p>
                <p className="text-[11px] text-gray-500">Assigned {when(t.createdAt)}</p>
                {t.remindAt && !done && <p className="mt-0.5 text-[11px] font-semibold text-amber-700">⏰ Reminder {localTime(t.remindAt).day === today && 'today · '}{when(t.remindAt)}</p>}
                {t.dueDay && <p className={`mt-0.5 text-[11px] ${overdue ? 'font-semibold text-red-600' : 'text-gray-500'}`}>Due {formatDay(t.dueDay)}{overdue && ' · overdue'}</p>}
                {t.clients.length > 0 && <p className="mt-0.5 text-[11px] text-gray-500">Client: {t.clients.join(', ')}</p>}
                {t.details && <Details text={t.details} />}
                <FileLinks files={[...t.voice, ...t.files]} />
              </div>
              <DoneBox id={t.id} title={t.title} done={done} disabled={!t.mayUpdate} />
            </div>
            <div className="mt-3 ml-8 border-t border-gray-200 pt-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wide text-gray-500 uppercase">Notes ({t.notes.length})</p>
                <StatusSelect key={t.status} id={t.id} status={t.status} disabled={!t.mayUpdate} />
              </div>
              <ul className="mt-1 space-y-2 empty:hidden">
                {t.notes.map((n) => (
                  <li key={n.id} className="text-sm"><p className="break-words whitespace-pre-wrap">{n.text}</p>
                    <p className="text-[11px] text-gray-500">{n.author} · {when(n.at)}{n.private && ' · only chosen people'}</p><FileLinks files={n.files} /></li>
                ))}
              </ul>
              {t.mayUpdate && <NoteForm id={t.id} people={people} />}
              {t.mayDelete && <DeleteTask id={t.id} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
