import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Brand } from '@/components/brand.tsx';
import { homeFor } from '@/lib/roles.ts';
import { getViewer } from '@/server/session.ts';
import { LoginForm } from './login-form.tsx';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage() {
  const viewer = await getViewer();
  if (viewer) redirect(homeFor(viewer.role));
  return (
    <main className="flex min-h-dvh items-center justify-center bg-gray-50 px-4 py-10">
      <div className="card w-full max-w-sm p-6 shadow-sm">
      <h1 className="text-2xl font-extrabold tracking-tight"><Brand /></h1>
      <p className="mt-1 mb-6 text-sm text-gray-500">Daily Work &amp; Expense Reporting</p>
      <LoginForm />
      </div>
    </main>
  );
}
