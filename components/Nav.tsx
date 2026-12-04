'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ICON = {
  rank: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M2.5 13.5v-4M8 13.5v-11M13.5 13.5v-7" /></svg>,
  run: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round"><path d="M4.5 2.8v10.4L13 8z" /></svg>,
  compare: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><rect x="2" y="3" width="4.5" height="10" rx="1" /><rect x="9.5" y="3" width="4.5" height="10" rx="1" /></svg>,
  cases: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"><path d="M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h.01M2.5 8h.01M2.5 12h.01" /></svg>,
};

const ITEMS = [
  { href: '/', label: '리더보드', icon: ICON.rank, match: (p: string) => p === '/' },
  { href: '/runs', label: '실행', icon: ICON.run, match: (p: string) => p.startsWith('/runs') },
  { href: '/compare', label: '비교', icon: ICON.compare, match: (p: string) => p.startsWith('/compare') },
  { href: '/cases', label: '테스트 케이스', icon: ICON.cases, match: (p: string) => p.startsWith('/cases') },
];

export default function Nav() {
  const path = usePathname();
  return (
    <nav>
      {ITEMS.map((it) => (
        <Link key={it.href} href={it.href} className={it.match(path) ? 'on' : ''}>
          {it.icon}
          {it.label}
        </Link>
      ))}
    </nav>
  );
}
