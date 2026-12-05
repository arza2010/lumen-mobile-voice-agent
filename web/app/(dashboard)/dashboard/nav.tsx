'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const TABS = [
  {
    href: '/dashboard',
    label: 'Overview',
    match: (p: string) => p === '/dashboard' || p.startsWith('/dashboard/calls'),
  },
  {
    href: '/dashboard/quality',
    label: 'Quality checks',
    match: (p: string) => p.startsWith('/dashboard/quality'),
  },
  {
    href: '/dashboard/engineering',
    label: 'Under the hood',
    match: (p: string) => p.startsWith('/dashboard/engineering'),
  },
];

export function DashNav() {
  const path = usePathname();
  return (
    <header className="m-nav">
      <Link href="/dashboard" className="m-brand" prefetch={false}>
        <span className="m-mark" aria-hidden="true" />
        Lumen Mobile <span className="m-brand-sub">support desk</span>
      </Link>
      <nav aria-label="Dashboard sections" className="m-tabs">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            prefetch={false}
            aria-current={t.match(path) ? 'page' : undefined}
            className="m-tab"
          >
            {t.label}
          </Link>
        ))}
      </nav>
      <Link href="/" className="m-try" prefetch={false}>
        Call the agent yourself
      </Link>
    </header>
  );
}
