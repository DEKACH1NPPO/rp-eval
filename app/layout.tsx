import type { Metadata } from 'next';
import Link from 'next/link';
import Nav from '@/components/Nav';
import ThemeToggle from '@/components/ThemeToggle';
import { suiteVersion } from '@/lib/db';
import { suiteSize } from '@/lib/queries';
import './globals.css';

export const metadata: Metadata = { title: 'RP Bench — 롤플레이 적합성 리더보드', description: 'LLM의 롤플레이 챗 적합성 평가' };
export const dynamic = 'force-dynamic';

const THEME_INIT = `try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark')t=matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const size = suiteSize();
  return (
    <html lang="ko" suppressHydrationWarning>
      <head>
        {/* 첫 화면이 그려지기 전에 테마를 정해 깜빡임을 막는다. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      </head>
      <body>
        <div className="shell">
          <aside className="side">
            <Link href="/" className="brand">
              <span className="logo">RP</span>
              <span>RP Bench<small>롤플레이 적합성 평가</small></span>
            </Link>
            <Nav />
            <div className="foot">
              <ThemeToggle />
              테스트셋 <b>v{suiteVersion()}</b><br />
              케이스 <b>{size.cases}</b> · 체크 <b>{size.checks}</b>
            </div>
          </aside>
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
