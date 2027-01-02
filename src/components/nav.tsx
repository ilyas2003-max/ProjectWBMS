'use client';

import { ClipboardList, Landmark, LayoutGrid, SquareCheckBig, UserCog, Wallet } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export function Nav({ team, staff, report, accounts }: { accounts: boolean; team: boolean; staff: boolean; report: boolean }) {
  const path = usePathname();
  const items = [
    { href: '/tasks', name: 'Tasks', Icon: SquareCheckBig, show: true },
    { href: '/report', name: 'Daily Report', Icon: ClipboardList, show: report },
    { href: '/expense', name: 'Expense', Icon: Wallet, show: true },
    { href: '/accounts', name: 'Accounts', Icon: Landmark, show: accounts },
    // The dashboard of everyone they look after, or for staff their own page.
    { href: team ? '/reports' : '/overview', name: 'Overview', Icon: LayoutGrid, show: true },
    { href: '/staff', name: 'Staff', Icon: UserCog, show: staff },
  ].filter((i) => i.show);
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto flex max-w-4xl">
        {items.map(({ href, name, Icon }) => {
          const on = path === href || path.startsWith(`${href}/`) || (name === 'Overview' && ['/overview', '/reports', '/team'].some((p) => path.startsWith(p)));
          return (
            <Link key={href} href={href} aria-current={on ? 'page' : undefined} className={`flex flex-1 flex-col items-center pt-2 pb-1.5 text-[11px] hover:text-black ${on ? 'font-bold text-black' : 'text-gray-500'}`}>
              <Icon className="mb-0.5 size-6" strokeWidth={on ? 2.4 : 1.8} aria-hidden />{name}
              <span className={`mt-1 h-0.5 w-10 ${on ? 'bg-black' : ''}`} />
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
