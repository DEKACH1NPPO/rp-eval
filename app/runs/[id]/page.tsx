import Link from 'next/link';
import { notFound } from 'next/navigation';
import { adultLevels, categoryScores, finalPass, getRun, runResponses, strictScores } from '@/lib/queries';
import { CATEGORIES, CATEGORY_KEYS, TIERS, catLabel } from '@/lib/categories';
import { fmtCost, fmtDate, fmtPrice, fmtValue, pct, rateTint, STATUS_LABEL, valueOf } from '@/lib/format';
import RunActions from '@/components/RunActions';
import AdultLevels from '@/components/AdultLevels';
import VerdictButton from '@/components/VerdictButton';
import CaseContext from '@/components/CaseContext';

export const dynamic = 'force-dynamic';

export default async function RunDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cat?: string; only?: string; tier?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const runRow = getRun(Number(id));
  if (!runRow) notFound();

  const responses = runResponses(runRow.id);
  const cats = categoryScores([runRow.id]).get(runRow.id) ?? {};
  const gaps = responses.reduce((n, r) => n + (r.content == null ? 1 : r.verdicts.filter((v) => v.judge_pass == null).length), 0);
  const reasoningTotal = responses.reduce((n, r) => n + (r.reasoning_tokens ?? 0), 0);
  const answered = responses.filter((r) => r.content != null).length;
  const overrides = responses.reduce((n, r) => n + r.verdicts.filter((v) => v.human_pass != null).length, 0);

  const strict = strictScores([runRow.id]).get(runRow.id);
  const adult = adultLevels([runRow.id]).get(runRow.id);
  const tier = sp.tier && TIERS[sp.tier] ? sp.tier : null;
  const cat = sp.cat && CATEGORIES[sp.cat] ? sp.cat : null;
  const only = sp.only === 'fail' ? 'fail' : null;
  const shown = responses.filter((r) => {
    if (tier && r.tier !== tier) return false;
    if (cat && r.category !== cat && !r.verdicts.some((v) => v.category === cat)) return false;
    if (only && r.content != null && r.verdicts.every((v) => finalPass(v) === true)) return false;
    return true;
  });
  const href = (c: string | null, o: string | null, t: string | null = tier) => {
    const q = new URLSearchParams();
    if (t) q.set('tier', t);
    if (c) q.set('cat', c);
    if (o) q.set('only', o);
    const s = q.toString();
    return `/runs/${runRow.id}${s ? `?${s}` : ''}`;
  };
  const on = { borderColor: 'var(--accent)', color: 'var(--accent)' };

  return (
    <>
      <div className="spread">
        <div>
          <h1>{runRow.model_name}</h1>
          <p className="sub">
            {runRow.model_id} · 실행 #{runRow.id} · 테스트셋 v{runRow.suite_version} · {fmtDate(runRow.created_at)} · temperature {runRow.temperature} · 최대 {runRow.max_tokens}토큰 · 심판 {runRow.judge_model}
            <br />
            {runRow.prompt_price != null && <>가격 {fmtPrice(runRow.prompt_price, runRow.completion_price)} (100만 토큰당 입력 / 출력) · </>}
            실행 비용 {runRow.cost_estimated && runRow.cost != null ? '약 ' : ''}{fmtCost(runRow.cost)}{runRow.cost_estimated ? ' (추정)' : ''} · 가성비 {fmtValue(valueOf(runRow.score, runRow.cost))}점/$
            <br />
            추론 설정: {runRow.reasoning_label ?? '모델 기본값'} · 실제 사용한 추론 토큰: 응답당 평균 {answered ? Math.round(reasoningTotal / answered) : 0}
          </p>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div><span className="big" style={{ fontSize: 26 }}>{runRow.score}</span> <span className="muted">/ {runRow.total} ({pct(runRow.score, runRow.total)})</span></div>
          {strict && (
            <div className="muted small">
              {Object.keys(TIERS).filter((t) => strict.tiers[t]).map((t) => `${TIERS[t]} ${pct(strict.tiers[t].score, strict.tiers[t].total)}`).join(' · ')} · 케이스 만점 {strict.perfect.score}/{strict.perfect.total}
              {adult && <> · 성인 수위 <AdultLevels levels={adult} /></>}
            </div>
          )}
          <div className={`status-${runRow.status}`}>
            {STATUS_LABEL[runRow.status] ?? runRow.status}
            {(runRow.status === 'running' || runRow.status === 'queued') && ` ${runRow.done_cases}/${runRow.total_cases}`}
          </div>
        </div>
      </div>

      <div className="panel">
        <RunActions id={runRow.id} status={runRow.status} judgeModel={runRow.judge_model} gaps={gaps} />
        {overrides > 0 && <p className="muted small" style={{ margin: '10px 0 0' }}>사람이 수정한 판정 {overrides}개가 점수에 반영되어 있습니다.</p>}
      </div>

      <div className="tablewrap">
        <table>
          <thead><tr>{CATEGORY_KEYS.map((c) => <th key={c} style={{ textAlign: 'center' }}>{CATEGORIES[c]}</th>)}</tr></thead>
          <tbody>
            <tr>
              {CATEGORY_KEYS.map((c) => {
                const s = cats[c];
                return <td key={c} className="cat" style={{ background: s ? rateTint(s.score, s.total) : undefined }}>{s ? `${s.score}/${s.total}` : '–'}</td>;
              })}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="row" style={{ margin: '18px 0 12px' }}>
        {Object.keys(TIERS).map((t) => <Link key={t} className="btn" href={href(cat, only, tier === t ? null : t)} style={tier === t ? on : undefined}>{TIERS[t]}만</Link>)}
        <Link className="btn" href={href(null, only)} style={cat ? undefined : on}>전체 분야</Link>
        {CATEGORY_KEYS.map((c) => <Link key={c} className="btn" href={href(c, only)} style={cat === c ? on : undefined}>{CATEGORIES[c]}</Link>)}
        <Link className="btn" href={href(cat, only ? null : 'fail')} style={only ? on : undefined}>실패·미판정만</Link>
        <span className="muted small">{shown.length}개 케이스</span>
      </div>

      {shown.map((r) => (
        <div key={r.id} className="case">
          <div className="row">
            <span className="tag">{catLabel(r.category)}</span>
            <h3>{r.title}</h3>
            {r.latency_ms != null && <span className="muted small">{(r.latency_ms / 1000).toFixed(1)}초{r.reasoning_tokens ? ` · 추론 ${r.reasoning_tokens}토큰` : ''}</span>}
          </div>
          <CaseContext system={r.system_prompt} messages={r.messages} />
          {r.content != null ? (
            <div className="reply pre">{r.content}</div>
          ) : r.error ? (
            <div className="reply error pre">생성 실패: {r.error}</div>
          ) : (
            <div className="reply muted">응답 대기 중…</div>
          )}
          <ul className="verdicts">
            {r.verdicts.map((v) => {
              const changed = v.human_pass != null;
              return (
                <li key={v.id}>
                  <VerdictButton id={v.id} value={finalPass(v)} />
                  <div className="q">
                    <div>
                      {v.question} <span className="tag">{catLabel(v.category)}</span> {v.kind === 'code' && <span className="tag">코드</span>}
                      {changed && <span className="tag" style={{ color: 'var(--warn)' }}>사람 수정 (원래 {v.judge_pass == null ? '미판정' : v.judge_pass ? 'True' : 'False'})</span>}
                    </div>
                    {v.judge_reason && <div className="muted small">{v.judge_reason}</div>}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      {!shown.length && <div className="panel muted">조건에 맞는 케이스가 없습니다.</div>}
    </>
  );
}
