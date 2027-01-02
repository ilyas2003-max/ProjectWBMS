import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/index.ts';
import { deletesAnything, deletesStaff, managesStaff, ROLE_NAME, ROLES, seesLogins } from '@/lib/roles.ts';
import { DeleteButton } from '@/components/delete-button.tsx';
import { SearchBox } from '@/components/search-box.tsx';
import { found, readSearch } from '@/lib/search.ts';
import { PageTitle } from '@/components/page-title.tsx';
import { OnlineDot } from '@/components/online-dot.tsx';
import { HeadBadge } from '@/components/department.tsx';
import { onlineNow } from '@/server/activity.ts';
import { listClients } from '@/server/clients.ts';
import { byDepartment, departmentHeads, headNames, listDepartments, listPeople, mayManageCeo } from '@/server/people.ts';
import { getSettings, loadDays } from '@/server/reports.ts';
import { SLOT_NAME } from '@/lib/rules.ts';
import { formatTime, localTime } from '@/lib/time.ts';
import { requireViewer } from '@/server/session.ts';
import { ClientUpload } from './client-upload.tsx';
import { DepartmentForm, PersonForm, TimesForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Staff' };

export default async function StaffPage({ searchParams }: PageProps<'/staff'>) {
  const viewer = await requireViewer();
  if (!managesStaff(viewer.role)) notFound();
  const search = readSearch((await searchParams).q);
  const db = await getDb();
  const now = new Date();
  const today = localTime(now).day;
  const [people, departments, times, heads, online, days, ceoToo] = await Promise.all([listPeople(db, viewer), listDepartments(db), getSettings(db), departmentHeads(db), onlineNow(db, viewer, now), loadDays(db, viewer, { from: today, to: today }, now), mayManageCeo(db, viewer)]);
  const roles = ROLES.filter((r) => ceoToo || r !== 'ceo');
  /** The reports each person has sent today. */
  const sentToday = new Map(days.map((d) => [d.staff.id, d.reports.filter((r) => r.submittedAt)]));
  const mayDelete = deletesStaff(viewer.role);
  const all = deletesAnything(viewer.role);
  const clients = await listClients(db);
  const shown = people.filter((p) => found(search, [p.name, p.phone, ROLE_NAME[p.role], p.designation, p.department, p.active ? null : 'Switched off']));
  const isHead = (p: { id: string; departmentId: string | null }) => heads.get(p.departmentId ?? '')?.some((h) => h.id === p.id);
  return (
    <>
      <PageTitle title="Staff">{seesLogins(viewer.role) && <Link href="/staff/activity" className="chip font-semibold text-black">Login activity</Link>}</PageTitle>
      <div className="card divide-y divide-gray-200 overflow-hidden">
        <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">Add a staff member</span></summary><div className="px-3 pb-3"><PersonForm roles={roles} departments={departments} /></div></details>
        <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">Departments ({departments.length})</span></summary><div className="px-3 pb-3">
          {!departments.length && <p className="mt-2 text-sm text-gray-700">None yet.</p>}
          <ul className="mt-2 divide-y divide-gray-100 text-sm">{departments.map((d) => (
            <li key={d.id} className="flex justify-between gap-3 py-2"><b className="font-semibold">{d.name}</b>
              <span className="text-right text-gray-600">{headNames(heads, d.id) ? `Head: ${headNames(heads, d.id)}` : 'No head yet'}
                {all && <span className="block"><DeleteButton kind="department" id={d.id} name={d.name} /></span>}</span></li>
          ))}</ul>
          <p className="mt-1 text-xs text-gray-600">The Head of Department is the person with the role Manager in that department.</p><DepartmentForm /></div></details>
        <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">Clients ({clients.length})</span></summary><div className="px-3 pb-3">
          <ClientUpload />
          {!clients.length && <p className="mt-2 text-sm text-gray-700">None yet.</p>}
          <ul className="mt-2 divide-y divide-gray-100 text-sm">{clients.map((c) => (
            <li key={c.id} className="flex justify-between gap-3 py-2"><span className="min-w-0 wrap-anywhere">{c.name}</span>{all && <DeleteButton kind="client" id={c.id} name={c.name} />}</li>
          ))}</ul></div></details>
        <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">Report times</span></summary><div className="px-3 pb-3"><TimesForm times={times} /></div></details>
      </div>
      <h2 className="section-title mt-6 mb-3">{search ? `${shown.length} of ${people.length}` : people.length} accounts{online && <span className="font-normal text-gray-600"> · {online.size} online</span>}</h2>
      <SearchBox label="Search staff by name, phone, role or department" />
      {!shown.length && <p className="card px-3 py-8 text-center text-sm text-gray-600">No staff found for “{search}”.</p>}
      <div className="space-y-5">
        {byDepartment(shown).map((g) => (
          <section key={g.id} className="card overflow-hidden">
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-gray-200 bg-gray-50 px-3 py-2"><span className="text-sm font-bold">{g.name} <span className="text-sm font-normal text-gray-500">({g.people.length})</span></span>
              {g.id && <span className="text-xs text-gray-600">{headNames(heads, g.id) ? `Head: ${headNames(heads, g.id)}` : 'No head yet'}</span>}</h3>
            <ul className="divide-y divide-gray-200">
              {g.people.map((p) => (
                <li key={p.id}>
                  <details className="fold">
                    <summary>
                      <span className="min-w-0 flex-1"><span className={`block text-sm font-semibold break-words ${p.active ? '' : 'text-gray-500 line-through'}`}>{p.name}</span>
                        <span className="block text-xs text-gray-600">{p.designation && `${p.designation} · `}{ROLE_NAME[p.role]} · {p.phone}{!p.active && ' · Switched off'}</span>
                        {!!sentToday.get(p.id)?.length && <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-gray-600">{sentToday.get(p.id)!.map((r) => (
                          <span key={r.slot}>{SLOT_NAME[r.slot]} <b className={`font-semibold ${r.status === 'late' ? 'text-red-600' : 'text-green-700'}`}>{formatTime(r.submittedAt!)}{r.status === 'late' && ' · Late'}</b></span>
                        ))}</span>}
                        {isHead(p) && <span className="mt-1 block"><HeadBadge /></span>}</span>
                      {online && p.active && <OnlineDot online={online.has(p.id)} />}
                    </summary>
                    <div className="px-3 pb-3">{p.role === 'ceo' && !ceoToo ? <p className="text-sm text-gray-600">Only the CEO can change this account.</p> : <PersonForm person={p} roles={roles} departments={departments} />}
                      {mayDelete && (ceoToo || p.role !== 'ceo') && p.id !== viewer.id && <div className="mt-3"><DeleteButton kind="person" id={p.id} name={p.name} all={all} label="Delete account" /></div>}</div>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
