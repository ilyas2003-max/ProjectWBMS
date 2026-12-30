import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDb } from '@/db/index.ts';
import { managesStaff, ROLE_NAME, ROLES, seesLogins } from '@/lib/roles.ts';
import { PageTitle } from '@/components/page-title.tsx';
import { OnlineDot } from '@/components/online-dot.tsx';
import { HeadBadge } from '@/components/department.tsx';
import { onlineNow } from '@/server/activity.ts';
import { byDepartment, departmentHeads, headNames, listDepartments, listPeople } from '@/server/people.ts';
import { getSettings } from '@/server/reports.ts';
import { requireViewer } from '@/server/session.ts';
import { DepartmentForm, PersonForm, TimesForm } from './forms.tsx';

export const metadata: Metadata = { title: 'Staff' };

export default async function StaffPage() {
  const viewer = await requireViewer();
  if (!managesStaff(viewer.role)) notFound();
  const db = await getDb();
  const [people, departments, times, heads, online] = await Promise.all([listPeople(db, viewer), listDepartments(db), getSettings(db), departmentHeads(db), onlineNow(db, viewer, new Date())]);
  const isHead = (p: { id: string; departmentId: string | null }) => heads.get(p.departmentId ?? '')?.some((h) => h.id === p.id);
  return (
    <>
      <PageTitle title="Staff">{seesLogins(viewer.role) && <Link href="/staff/activity" className="chip font-semibold text-black">Login activity</Link>}</PageTitle>
      <div className="card divide-y divide-gray-200 overflow-hidden">
        <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">Add a staff member</span></summary><div className="px-3 pb-3"><PersonForm roles={[...ROLES]} departments={departments} /></div></details>
        <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">Departments ({departments.length})</span></summary><div className="px-3 pb-3">
          {!departments.length && <p className="mt-2 text-sm text-gray-700">None yet.</p>}
          <ul className="mt-2 divide-y divide-gray-100 text-sm">{departments.map((d) => (
            <li key={d.id} className="flex justify-between gap-3 py-2"><b className="font-semibold">{d.name}</b>
              <span className="text-right text-gray-600">{headNames(heads, d.id) ? `Head: ${headNames(heads, d.id)}` : 'No head yet'}</span></li>
          ))}</ul>
          <p className="mt-1 text-xs text-gray-600">The Head of Department is the person with the role Manager in that department.</p><DepartmentForm /></div></details>
        <details className="fold"><summary className="text-sm font-semibold"><span className="flex-1">Report times</span></summary><div className="px-3 pb-3"><TimesForm times={times} /></div></details>
      </div>
      <h2 className="section-title mt-6 mb-3">{people.length} accounts{online && <span className="font-normal text-gray-600"> · {online.size} online</span>}</h2>
      <div className="space-y-5">
        {byDepartment(people).map((g) => (
          <section key={g.id} className="card overflow-hidden">
            <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-gray-200 bg-gray-50 px-3 py-2"><span className="text-sm font-bold">{g.name} <span className="text-sm font-normal text-gray-500">({g.people.length})</span></span>
              {g.id && <span className="text-xs text-gray-600">{headNames(heads, g.id) ? `Head: ${headNames(heads, g.id)}` : 'No head yet'}</span>}</h3>
            <ul className="divide-y divide-gray-200">
              {g.people.map((p) => (
                <li key={p.id}>
                  <details className="fold">
                    <summary>
                      <span className="min-w-0 flex-1"><span className={`block text-sm font-semibold break-words ${p.active ? '' : 'text-gray-500 line-through'}`}>{p.name}</span>
                        <span className="block text-xs text-gray-600">{ROLE_NAME[p.role]} · {p.phone}{!p.active && ' · Switched off'}</span>
                        {isHead(p) && <span className="mt-1 block"><HeadBadge /></span>}</span>
                      {online && p.active && <OnlineDot online={online.has(p.id)} />}
                    </summary>
                    <div className="px-3 pb-3"><PersonForm person={p} roles={[...ROLES]} departments={departments} /></div>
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
