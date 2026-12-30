import { redirect } from 'next/navigation';
import { homeFor } from '@/lib/roles.ts';
import { requireViewer } from '@/server/session.ts';

export default async function Home() {
  redirect(homeFor((await requireViewer()).role));
}
