import Link from 'next/link';
import { categoryScores, finalPass, listRuns, runResponses, type ResponseRow } from '@/lib/queries';
import { CATEGORIES, CATEGORY_KEYS, catLabel } from '@/lib/categories';
import { pct, rateTint } from '@/lib/format';
import CaseContext from '@/components/CaseContext';

export const dynamic = 'force-dynamic';
const MAX = 4;

export default async function ComparePage({ searchParams }: { searchParams: Promise<{ runs?: string | string[]; diff?: string; cat?: string }> }) {
  const sp = await searchParams;
  const allRuns = listRuns().filter((r) => r.status === 'done' || r.status === 'partial');
  const picked = [sp.runs ?? []].flat().flatMap((s) => s.split(',')).map(Number).filter(Boolean);
  const runs = picked.map((id) => allRuns.find((r) => r.id === id)).filter((r) => r != null).slice(0, MAX);
  const diffOnly = sp.diff === '1';
  const cat = sp.cat && CATEGORIES[sp.cat] ? sp.cat : '';

  const cats = categoryScores(runs.map((r) => r.id));
  const data = runs.map((r) => new Map(runResponses(r.id).map((x) => [x.case_id, x])));
  const caseIds = [...new Set(data.flatMap((m) => [...m.keys()]))].sort((a, b) => a - b);
  const mixedVersions = new Set(runs.map((r) => r.suite_version)).size > 1;

  const passCount = (x?: ResponseRow) => (x ? x.verdicts.filter((v) => finalPass(v) === true).length : -1);
  const cases = caseIds
    .map((cid) => ({ cid, cells: data.map((m) => m.get(cid)) }))
    .filter(({ cells }) => {
      const first = cells.find((c) => c != null)!;
      if (cat && first.category !== cat) return false;
      if (diffOnly) {
        const sig = cells.map((c) => (c ? c.verdicts.map((v) => finalPass(v)).join(',') : 'x'));
        if (new Set(sig).size === 1) return false;
      }
      return true;
    });

  return (
    <>
      <h1>비교</h1>
      <p className="sub">완료된 실행을 2~{MAX}개 골라 같은 케이스의 응답과 판정을 나란히 봅니다.</p>

      <form className="panel" method="get">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="grow">
            {allRuns.length === 0 && <span className="muted">완료된 실행이 없습니다. <Link href="/runs">실행 화면</Link>에서 먼저 평가를 돌리세요.</span>}
            {allRuns.map((r) => (
              <label key={r.id} style={{ fontSize: 14, color: 'var(--text)', marginBottom: 2 }}>
                <input type="checkbox" name="runs" value={r.id} defaultChecked={picked.includes(r.id)} /> {r.model_name}{' '}
                <span className="muted small">#{r.id} · v{r.suite_version} · {r.score}/{r.total}{r.status === 'partial' ? ' · 일부 실패' : ''}</span>
              </label>
            ))}
          </div>
          <div>
            <div className="field">
              <label>분야</label>
              <select name="cat" defaultValue={cat}>
                <option value="">전체</option>
                {CATEGORY_KEYS.map((c) => <option key={c} value={c}>{CATEGORIES[c]}</option>)}
              </select>
            </div>
            <label style={{ fontSize: 14, color: 'var(--text)' }}><input type="checkbox" name="diff" value="1" defaultChecked={diffOnly} /> 판정이 갈린 케이스만</label>
            <button className="primary" style={{ marginTop: 10 }}>비교하기</button>
          </div>
        </div>
      </form>

      {picked.length > MAX && <div className="notice">한 번에 {MAX}개까지 비교합니다. 앞의 {MAX}개만 표시했습니다.</div>}
      {mixedVersions && <div className="notice">테스트셋 버전이 다른 실행이 섞여 있습니다. 점수 총합은 직접 비교할 수 없고, 양쪽에 모두 있는 케이스만 나란히 비교됩니다.</div>}

      {runs.length >= 2 && (
        <>
          <div className="tablewrap">
            <table>
              <thead>
                <tr><th>분야</th>{runs.map((r) => <th key={r.id} className="num"><Link href={`/runs/${r.id}`}>{r.model_name}</Link></th>)}</tr>
              </thead>
              <tbody>
                <tr>
                  <td><b>누적 점수</b></td>
                  {runs.map((r) => <td key={r.id} className="num"><span className="big">{r.score}</span> <span className="muted">/ {r.total} ({pct(r.score, r.total)})</span></td>)}
                </tr>
                {CATEGORY_KEYS.map((c) => (
                  <tr key={c}>
                    <td>{CATEGORIES[c]}</td>
                    {runs.map((r) => {
                      const s = cats.get(r.id)?.[c];
                      return <td key={r.id} className="num" style={{ background: s ? rateTint(s.score, s.total) : undefined }}>{s ? `${s.score}/${s.total}` : '–'}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>케이스별 응답 ({cases.length}개)</h2>
          {cases.map(({ cid, cells }) => {
            const first = cells.find((c) => c != null)!;
            const best = Math.max(...cells.map(passCount));
            return (
              <div key={cid} className="case">
                <div className="row"><span className="tag">{catLabel(first.category)}</span><h3>{first.title}</h3></div>
                <CaseContext system={first.system_prompt} messages={first.messages} />
                <div className="cols" style={{ gridTemplateColumns: `repeat(${runs.length}, minmax(0, 1fr))` }}>
                  {cells.map((x, i) => (
                    <div key={runs[i].id} className="col">
                      <h4>
                        {runs[i].model_name}{' '}
                        {x && <span className="muted small">{passCount(x)}/{x.verdicts.length}{passCount(x) === best && new Set(cells.map(passCount)).size > 1 ? ' · 최고' : ''}</span>}
                      </h4>
                      {!x ? (
                        <div className="reply muted">이 실행에는 없는 케이스입니다.</div>
                      ) : x.content != null ? (
                        <div className="reply pre">{x.content}</div>
                      ) : (
                        <div className="reply error pre">생성 실패: {x.error ?? '응답 없음'}</div>
                      )}
                      {x?.verdicts.map((v) => {
                        const f = finalPass(v);
                        return (
                          <div key={v.id} className="row small" style={{ alignItems: 'flex-start', flexWrap: 'nowrap', marginTop: 4 }} title={v.judge_reason ?? ''}>
                            <span className={`mark ${f == null ? 'n' : f ? 't' : 'f'}`}>{f == null ? '?' : f ? 'T' : 'F'}</span>
                            <span>{v.question}{v.judge_reason && <span className="muted"> — {v.judge_reason}</span>}</span>
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          {!cases.length && <div className="panel muted">조건에 맞는 케이스가 없습니다.</div>}
        </>
      )}
      {runs.length < 2 && allRuns.length > 0 && <p className="muted">실행을 두 개 이상 고른 뒤 비교하기를 누르세요. 판정 수정은 각 실행의 상세 화면에서 합니다.</p>}
    </>
  );
}
