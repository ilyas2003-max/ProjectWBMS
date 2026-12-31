import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Logo } from '@/components/brand.tsx';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@/db/index.ts';
import { staff } from '@/db/schema.ts';
import { checkPin } from '@/lib/pin.ts';
import { homeFor, ROLES } from '@/lib/roles.ts';
import { getViewer } from '@/server/session.ts';
import { LoginForm, type DemoLogin } from './login-form.tsx';

export const metadata: Metadata = { title: 'Log in' };

const DEMO_PIN = '1234';

/** On this computer only: the accounts that still have the demo PIN, so they can be tried with one tap. Never online. */
async function demoLogins(): Promise<DemoLogin[]> {
  if (process.env.NODE_ENV !== 'development') return [];
  const people = await (await getDb()).select({ name: staff.name, phone: staff.phone, role: staff.role, pinHash: staff.pinHash })
    .from(staff).where(eq(staff.active, true)).orderBy(asc(staff.name));
  const open = await Promise.all(people.map((p) => checkPin(DEMO_PIN, p.pinHash).catch(() => false)));
  return people.filter((_, i) => open[i]).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))
    .map(({ name, phone, role }) => ({ name, phone, role, pin: DEMO_PIN }));
}

export default async function LoginPage() {
  const viewer = await getViewer();
  if (viewer) redirect(homeFor(viewer.role));
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 px-4 py-10">
      <div className="card w-full max-w-sm p-6 shadow-sm">
      <div className="mb-6 flex items-center gap-3">
        <Logo className="size-14" />
        <div><h1 className="text-2xl leading-tight font-extrabold tracking-tight">DWMS</h1>
          <p className="text-sm text-gray-500">Daily Work &amp; Expense Reporting</p></div>
      </div>
      <LoginForm demo={await demoLogins()} />
      </div>
    </main>
  );
}
