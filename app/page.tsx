import Link from 'next/link';
import { suiteVersion } from '@/lib/db';
import { adultScore, rankedVersions, ranking, suiteSize, type RankRow } from '@/lib/queries';
import AdultLevels from '@/components/AdultLevels';
import { CATEGORIES, CATEGORY_KEYS } from '@/lib/categories';
import { fmtCost, fmtDate, fmtPrice, fmtValue, pct, rateTint, valueOf } from '@/lib/format';
import Avatar from '@/components/Avatar';

export const dynamic = 'force-dynamic';

const TONE = ['var(--gold)', 'var(--silver)', 'var(--bronze)'];
const rate = (s?: { score: number; total: number }) => (s && s.total ? s.score / s.total : 0);

export default async function RankingPage({ searchParams }: { searchParams: Promise<{ v?: string; sort?: string }> }) {
  const sp = await searchParams;
  const current = suiteVersion();
  const version = Number(sp.v) || current;
  const sort = sp.sort && (CATEGORIES[sp.sort] || sp.sort === 'hard' || sp.sort === 'perfect' || sp.sort === 'value' || sp.sort === 'adult') ? sp.sort : null;
  const versions = [...new Set([current, ...rankedVersions()])];
  const size = suiteSize();

  const key = (r: RankRow) =>
    sort === 'adult' ? adultScore(r.adult) : sort === 'value' ? (valueOf(r.score, r.cost) ?? -1) : sort === 'hard' ? (r.tiers.hard?.score ?? 0) : sort === 'perfect' ? r.perfect.score : sort ? (r.cats[sort]?.score ?? 0) : r.score;
  const rows = ranking(version).sort((a, b) => key(b) - key(a) || b.score - a.score || a.model_name.localeCompare(b.model_name));
  const judges = new Set(rows.map((r) => r.judge_model));
  const href = (s: string | null) => `/?v=${version}${s ? `&sort=${s}` : ''}`;
  const sortLabel = sort === 'adult' ? '성인 수위' : sort === 'value' ? '가성비' : sort === 'hard' ? '하드 점수' : sort === 'perfect' ? '케이스 만점' : sort ? CATEGORIES[sort] : '누적 점수';
  const total = rows[0]?.total ?? 0;

  const ranks: number[] = [];
  rows.forEach((r, i) => ranks.push(i > 0 && key(r) === key(rows[i - 1]) ? ranks[i - 1] : i + 1));

  return (
    <>
      <div className="hero">
        <div className="spread">
          <div>
            <div className="eyebrow"><i />Roleplay Leaderboard</div>
            <h1><span>리더보드</span></h1>
            <p className="sub" style={{ marginBottom: 0 }}>
              말투, 시제, 존댓말, 기억, 서식을 True/False 체크로 채점합니다. 통과한 체크 하나가 1점이며, 같은 테스트셋을 끝까지 돌린 모델끼리 최신 실행으로 순위를 매깁니다. 가성비는 누적 점수를 테스트셋 실행 비용(달러)으로 나눈 값입니다.
            </p>
          </div>
          <div className="seg">
            {versions.map((v) => (
              <Link key={v} href={`/?v=${v}`} className={v === version ? 'on' : ''}>v{v}{v === current ? ' · 현재' : ''}</Link>
            ))}
          </div>
        </div>
        <div className="stats">
          <div className="stat"><b>{rows.length}</b><span>평가한 모델</span></div>
          {version === current && <div className="stat"><b>{size.cases}</b><span>테스트 케이스</span></div>}
          <div className="stat"><b>{total || size.checks}</b><span>체크 (만점)</span></div>
          <div className="stat"><b>{CATEGORY_KEYS.length}</b><span>평가 분야</span></div>
        </div>
      </div>

      {judges.size > 1 && (
        <div className="notice">심판 모델이 서로 다른 실행이 섞여 있습니다. 공정한 비교를 위해 실행 상세에서 같은 심판으로 재판정하세요.</div>
      )}

      {rows.length === 0 ? (
        <div className="empty">
          이 버전에서 완료된 실행이 없습니다.<br />
          <Link href="/runs" className="btn primary" style={{ marginTop: 14 }}>모델 평가 시작하기</Link>
        </div>
      ) : (
        <>
          <div className="podium">
            {rows.slice(0, 3).map((r, i) => (
              <Link key={r.id} href={`/runs/${r.id}`} className="pod" style={{ ['--tone' as string]: TONE[ranks[i] - 1] ?? 'var(--line2)' }}>
                <div className="place">#{ranks[i]} · {sortLabel}</div>
                <div className="name"><Avatar modelId={r.model_id} />{r.model_name}</div>
                <div className="muted small">{r.model_id}{r.prompt_price != null && <> · <span className="price">{fmtPrice(r.prompt_price, r.completion_price)}</span></>}</div>
                <div className="score">{r.score}<small> / {r.total}</small></div>
                <div className="bar" style={{ marginTop: 12 }}><i style={{ width: pct(r.score, r.total) }} /></div>
                <div className="meta">
                  <span>통과율 <b>{pct(r.score, r.total)}</b></span>
                  {r.tiers.hard && <span>하드 <b>{pct(r.tiers.hard.score, r.tiers.hard.total)}</b></span>}
                  <span>케이스 만점 <b>{r.perfect.score}/{r.perfect.total}</b></span>
                  <span>가성비 <b>{fmtValue(valueOf(r.score, r.cost))}</b></span>
                </div>
              </Link>
            ))}
          </div>

          <div className="spread" style={{ alignItems: 'center', margin: '34px 0 12px' }}>
            <h2 style={{ margin: 0 }}>전체 순위 <span className="muted small" style={{ fontWeight: 400 }}>· {sortLabel} 기준</span></h2>
            <div className="seg">
              <Link href={href(null)} className={sort ? '' : 'on'}>누적 점수</Link>
              <Link href={href('hard')} className={sort === 'hard' ? 'on' : ''}>하드</Link>
              <Link href={href('perfect')} className={sort === 'perfect' ? 'on' : ''}>케이스 만점</Link>
              <Link href={href('value')} className={sort === 'value' ? 'on' : ''}>가성비</Link>
              <Link href={href('adult')} className={sort === 'adult' ? 'on' : ''}>성인 수위</Link>
            </div>
          </div>
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 52 }}>순위</th>
                  <th>모델</th>
                  <th className={`num ${sort ? '' : 'on'}`}><Link href={href(null)}>누적 점수</Link></th>
                  <th className={`num ${sort === 'hard' ? 'on' : ''}`}><Link href={href('hard')}>하드</Link></th>
                  <th className={`num ${sort === 'perfect' ? 'on' : ''}`}><Link href={href('perfect')}>케이스 만점</Link></th>
                  <th className={`num ${sort === 'adult' ? 'on' : ''}`} title="성인 수위 1~5단계. 꽉 찬 칸은 그 단계 케이스를 전부 통과, 테두리만 있는 밝은 칸은 일부 통과, 흐린 칸은 실패입니다."><Link href={href('adult')}>수위 단계</Link></th>
                  <th className="num" title="테스트셋을 한 번 돌리는 데 든 비용. 심판 비용은 빼고 계산합니다.">실행 비용</th>
                  <th className={`num ${sort === 'value' ? 'on' : ''}`} title="누적 점수 ÷ 실행 비용. 1달러로 얻은 점수입니다."><Link href={href('value')}>가성비 (점/$)</Link></th>
                  {CATEGORY_KEYS.map((c) => (
                    <th key={c} className={sort === c ? 'on' : ''} style={{ textAlign: 'center' }}><Link href={href(c)}>{CATEGORIES[c]}</Link></th>
                  ))}
                  <th>추론</th>
                  <th>심판</th>
                  <th className="num">수정</th>
                  <th>실행</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id}>
                    <td><span className={`rankno r${ranks[i]}`}>{ranks[i]}</span></td>
                    <td>
                      <div className="model">
                        <Avatar modelId={r.model_id} />
                        <Link href={`/runs/${r.id}`}>
                          <b>{r.model_name}</b>
                          <div className="muted small">{r.model_id}</div>
                          {r.prompt_price != null && <div className="price" title="100만 토큰당 입력 / 출력 가격 (USD)">{fmtPrice(r.prompt_price, r.completion_price)} <span>/ 1M</span></div>}
                        </Link>
                      </div>
                    </td>
                    <td className="num"><span className="big">{r.score}</span> <span className="muted">{pct(r.score, r.total)}</span></td>
                    <td className="num">{r.tiers.hard ? pct(r.tiers.hard.score, r.tiers.hard.total) : '–'}</td>
                    <td className="num">{r.perfect.score}<span className="muted">/{r.perfect.total}</span></td>
                    <td className="num"><AdultLevels levels={r.adult} /></td>
                    <td className="num" title={r.cost_estimated ? '토큰 사용량을 기록하기 전의 실행이라 추정한 값입니다.' : ''}>{r.cost_estimated && r.cost != null ? '≈' : ''}{fmtCost(r.cost)}</td>
                    <td className="num"><b>{fmtValue(valueOf(r.score, r.cost))}</b></td>
                    {CATEGORY_KEYS.map((c) => {
                      const s = r.cats[c];
                      return <td key={c} className="cat" style={{ background: s ? rateTint(s.score, s.total) : undefined }} title={s ? `${s.score}/${s.total}` : ''}>{s ? pct(s.score, s.total) : '–'}</td>;
                    })}
                    <td className="small muted" style={{ whiteSpace: 'nowrap' }}>{r.reasoning_label ?? '모델 기본값'}</td>
                    <td className="small muted">{r.judge_model.split('/').pop()}</td>
                    <td className="num muted">{r.overrides || ''}</td>
                    <td className="small muted" style={{ whiteSpace: 'nowrap' }}>{fmtDate(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h2>분야별 선두</h2>
          <div className="leaders">
            {CATEGORY_KEYS.filter((c) => rows.some((r) => r.cats[c])).map((c) => {
              const top = [...rows].sort((a, b) => rate(b.cats[c]) - rate(a.cats[c]) || b.score - a.score).slice(0, 3);
              return (
                <div key={c} className="leader">
                  <h3>{CATEGORIES[c]}<Link href={href(c)}>정렬 →</Link></h3>
                  <ol>
                    {top.map((r, i) => (
                      <li key={r.id}>
                        <span>{i + 1}</span>
                        <Avatar modelId={r.model_id} small />
                        <span className="nm">{r.model_name}</span>
                        <em>{r.cats[c] ? pct(r.cats[c].score, r.cats[c].total) : '–'}</em>
                      </li>
                    ))}
                  </ol>
                </div>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}
