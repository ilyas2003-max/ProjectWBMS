import type { Metadata } from 'next';
import { asc, eq } from 'drizzle-orm';
import Link from 'next/link';
import { getDb } from '@/db/index.ts';
import { staff } from '@/db/schema.ts';
import { canRecordVoice, deletesAnything } from '@/lib/roles.ts';
import { readSearch } from '@/lib/search.ts';
import { formatDay, formatTime, localTime } from '@/lib/time.ts';
import { DeleteButton } from '@/components/delete-button.tsx';
import { ListDates } from '@/components/list-dates.tsx';
import { SearchBox } from '@/components/search-box.tsx';
import { FileLinks } from '@/components/file-links.tsx';
import { PRIORITY_NAME, TASK_STATUS_NAME } from '@/lib/work.ts';
import { listClients } from '@/server/clients.ts';
import { keepListDates, readListDates } from '@/server/filter.ts';
import { listDepartments } from '@/server/people.ts';
import { requireViewer } from '@/server/session.ts';
import { listTasks, remindsToday, searchTasks, workloads, type TaskTab, type TaskView } from '@/server/tasks.ts';
import { DeleteTask, Details, DoneBox, NewTask, NoteForm, StatusSelect } from './forms.tsx';

export const metadata: Metadata = { title: 'Tasks' };
const TABS: [TaskTab, string][] = [['mine', 'All Tasks'], ['top', 'CEO']];
const COLOR = { high: 'text-red-600', medium: 'text-blue-600', low: 'text-black' };

export default async function TasksPage({ searchParams }: PageProps<'/tasks'>) {
  const viewer = await requireViewer();
  const q = await searchParams;
  const search = readSearch(q.q);
  const tab = TABS.find(([t]) => t === q.tab)?.[0] ?? 'mine';
  const db = await getDb();
  const now = new Date();
  const { day: today } = localTime(now);
  const dates = readListDates(q, 'dates', today);
  const givenDates = readListDates(q, 'given', today);
  const [list, given, people, departments, clients, loads] = await Promise.all([
    search || dates ? searchTasks(db, viewer, tab, search, now, dates) : listTasks(db, viewer, tab, now),
    givenDates ? searchTasks(db, viewer, 'given', '', now, givenDates) : listTasks(db, viewer, 'given', now),
    db.select({ id: staff.id, name: staff.name, role: staff.role, departmentId: staff.departmentId }).from(staff).where(eq(staff.active, true)).orderBy(asc(staff.name)),
    listDepartments(db), listClients(db), workloads(db, viewer, now),
  ]);
  const all = deletesAnything(viewer.role);
  const voice = canRecordVoice(viewer.role);
  const givenFound = search ? await searchTasks(db, viewer, 'given', search, now, dates) : [];
  const others = people.filter((p) => p.id !== viewer.id);
  return (
    <>
      <NewTask people={people} departments={departments} clients={clients} loads={loads} voice={voice} today={today}>
        <ListDates name="given" label="Dates of the tasks you assigned" first="Open and today's" dates={givenDates} today={today} />
        {given.length ? <TaskList mayDeleteNotes={all} voice={voice} given list={given} today={today} people={others} /> : <p className="py-3 text-sm text-gray-500">{givenDates ? 'You assigned no task in these dates.' : 'No tasks assigned yet.'}</p>}
      </NewTask>
      <SearchBox label="Search tasks" />
      <nav aria-label="Task lists" className="mb-3 flex border-b border-gray-200">
        {TABS.map(([t, name]) => (
          <Link key={t} href={`/tasks?${new URLSearchParams({ tab: t, ...(search ? { q: search } : {}), ...keepListDates(q, ['dates', 'given']) })}`} aria-current={t === tab ? 'page' : undefined} className={`flex-1 border-b-2 py-2.5 text-center text-sm not-first:border-l not-first:border-l-gray-200 ${t === tab ? 'border-b-black font-bold' : 'border-b-transparent font-medium text-gray-500'}`}>{name}</Link>
        ))}
      </nav>
      <ListDates name="dates" label="Dates of the tasks" first="Open and today's" dates={dates} today={today} />
      {list.length ? <TaskList mayDeleteNotes={all} voice={voice} list={list} today={today} people={others} /> : <p className="card px-3 py-8 text-center text-sm text-gray-600">{search ? `No task found for “${search}”.` : dates ? 'No task was assigned in these dates.' : 'No open tasks here.'}</p>}
      {givenFound.length > 0 && <section className="mt-6"><h2 className="section-title mb-2">Assigned by you <span className="font-normal text-gray-500">({givenFound.length})</span></h2>
        <TaskList mayDeleteNotes={all} voice={voice} given list={givenFound} today={today} people={others} /></section>}
    </>
  );
}

const when = (d: Date) => `${formatDay(localTime(d).day)}, ${formatTime(d)}`;

/** given: the tasks you assigned, with the status of the task as a whole. Otherwise your own tasks with your own status. */
function TaskList({ list, today, people, given = false, mayDeleteNotes, voice }: { mayDeleteNotes: boolean; voice: boolean; list: TaskView[]; today: string; people: { id: string; name: string }[]; given?: boolean }) {
  return (
    <ol className="card divide-y divide-gray-200 overflow-hidden">
      {list.map((t, i) => {
        const remind = remindsToday(t, today);
        const done = t.status === 'completed';
        const doing = t.people.filter((p) => p.active);
        const shared = doing.length > 1;
        const all = given ? Math.max(1, doing.length) : 0;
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
                {done && t.completedDay && <p className="mt-1 text-xs font-semibold text-green-700">✓ Completed on {formatDay(t.completedDay)}</p>}
                {shared && (
                  <details open={doing.length <= 5} className="mt-1.5 text-xs"><summary className="tap cursor-pointer font-semibold">{doing.filter((p) => p.status === 'completed').length} of {doing.length} completed</summary>
                    <ul className="mt-1 space-y-1 border-l-2 border-gray-200 pl-2.5">{doing.map((p) => (
                      <li key={p.id} className="flex justify-between gap-3"><span className="min-w-0 break-words">{p.name}</span>
                        <span className={`shrink-0 ${p.status === 'completed' ? 'font-semibold text-green-700' : p.status === 'blocked' ? 'font-semibold text-red-600' : 'text-gray-500'}`}>{TASK_STATUS_NAME[p.status]}{p.completedDay && ` · ${formatDay(p.completedDay)}`}</span></li>
                    ))}</ul></details>
                )}
              </div>
              <DoneBox id={t.id} title={t.title} done={done} disabled={!t.mayUpdate} all={all} />
            </div>
            <div className="mt-3 border-t sm:ml-8 border-gray-200 pt-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wide text-gray-500 uppercase">Notes ({t.notes.length})</p>
                <span className="flex items-center gap-1.5">{shared && <span className="text-[11px] text-gray-500">{given ? 'All' : 'Your status'}</span>}
                  <StatusSelect key={t.status} id={t.id} status={t.status} disabled={!t.mayUpdate} all={all} /></span>
              </div>
              <ul className="mt-1 space-y-2 empty:hidden">
                {t.notes.map((n) => (
                  <li key={n.id} className="text-sm"><p className="wrap-anywhere whitespace-pre-wrap">{n.text}</p>
                    <p className="text-[11px] text-gray-500">{n.author} · {when(n.at)}{n.private && ' · only chosen people'}</p><FileLinks files={n.files} />{mayDeleteNotes && <DeleteButton kind="note" id={n.id} name={n.text} />}</li>
                ))}
              </ul>
              {t.mayUpdate && <NoteForm id={t.id} people={people} voice={voice} />}
              {t.mayDelete && <DeleteTask id={t.id} />}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
