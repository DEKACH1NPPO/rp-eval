import Link from 'next/link';
import { suiteVersion } from '@/lib/db';
import { listCases } from '@/lib/queries';
import { CATEGORIES, CATEGORY_KEYS } from '@/lib/categories';

export const dynamic = 'force-dynamic';

export default function CasesPage() {
  const cases = listCases();
  const total = cases.reduce((n, c) => n + c.checks, 0);
  return (
    <>
      <div className="spread">
        <div>
          <h1>테스트 케이스</h1>
          <p className="sub">테스트셋 v{suiteVersion()} · 케이스 {cases.length}개 (기본 {cases.filter((c) => c.tier !== 'hard').length}, 하드 {cases.filter((c) => c.tier === 'hard').length}) · 체크 {total}개 (만점 {total}점)</p>
        </div>
        <Link className="btn primary" href="/cases/new">케이스 추가</Link>
      </div>
      {CATEGORY_KEYS.map((cat) => {
        const list = cases.filter((c) => c.category === cat);
        if (!list.length) return null;
        return (
          <div key={cat}>
            <h2>{CATEGORIES[cat]} <span className="muted small">{list.length}개</span></h2>
            <table>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/cases/${c.id}`}>{c.title}</Link>{c.tier === 'hard' && <> <span className="tag" style={{ color: 'var(--warn)' }}>하드</span></>}</td>
                    <td className="num muted small" style={{ width: 200 }}>
                      체크 {c.checks}개{c.code_checks ? ` (코드 ${c.code_checks})` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </>
  );
}
