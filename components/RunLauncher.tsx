'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { fmtCost, fmtDate, fmtPrice, pct, STATUS_LABEL } from '@/lib/format';

type Model = {
  id: string; name: string; context: number | null; promptPrice: number | null; completionPrice: number | null;
  reasoning?: { mandatory: boolean; efforts: string[] | null } | null;
};
type Run = {
  id: number; model_id: string; model_name: string; judge_model: string; suite_version: number; status: string;
  total_cases: number; done_cases: number; created_at: string; score: number; total: number; reasoning_label: string | null;
  prompt_price: number | null; completion_price: number | null; cost: number | null; cost_estimated: number;
};
type State = { runs: Run[]; hasKey: boolean; judgeDefault: string; suiteVersion: number; suite: { cases: number; checks: number } };

const price = (m: Model) =>
  m.promptPrice == null ? '' : `$${m.promptPrice.toFixed(2)} / $${(m.completionPrice ?? 0).toFixed(2)}`;

/** 추론 끄기를 골랐을 때 이 모델에서 실제로 어떻게 되는지 */
const reasoningNote = (m: Model) => {
  if (m.reasoning === undefined) return '';
  if (m.reasoning === null) return '추론 없음';
  if (!m.reasoning.mandatory) return '추론 끄기 가능';
  const lowest = m.reasoning.efforts?.[m.reasoning.efforts.length - 1];
  return lowest ? `추론 필수 (최소 ${lowest})` : '추론 필수';
};

export default function RunLauncher() {
  const [state, setState] = useState<State | null>(null);
  const [models, setModels] = useState<Model[]>([]);
  const [modelError, setModelError] = useState('');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Model[]>([]);
  const [judge, setJudge] = useState('');
  const [temperature, setTemperature] = useState('0.8');
  const [maxTokens, setMaxTokens] = useState('4000');
  const [reasoning, setReasoning] = useState<'off' | 'default'>('off');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const res = await fetch('/api/runs', { cache: 'no-store' });
    if (res.ok) setState(await res.json());
  }, []);

  useEffect(() => {
    refresh();
    fetch('/api/models')
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error);
        setModels(j.models);
      })
      .catch((e) => setModelError(String(e.message ?? e)));
  }, [refresh]);

  // 저장된 심판 모델이 없으면 목록에서 가장 최신의 Claude Opus 계열을 기본값으로 제안한다.
  useEffect(() => {
    if (judge || !state) return;
    if (state.judgeDefault) setJudge(state.judgeDefault);
    else {
      const guess = models.find((m) => /^anthropic\/claude.*opus/i.test(m.id));
      if (guess) setJudge(guess.id);
    }
  }, [state, models, judge]);

  const running = state?.runs.some((r) => r.status === 'running' || r.status === 'queued') ?? false;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, [running, refresh]);

  const filtered = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return models.filter((m) => words.every((w) => m.id.toLowerCase().includes(w) || m.name.toLowerCase().includes(w))).slice(0, 80);
  }, [models, query]);

  const toggle = (m: Model) =>
    setSelected((s) => (s.some((x) => x.id === m.id) ? s.filter((x) => x.id !== m.id) : [...s, m]));

  const addManual = () => {
    const id = query.trim();
    if (id && !selected.some((x) => x.id === id)) setSelected((s) => [...s, { id, name: id, context: null, promptPrice: null, completionPrice: null, reasoning: undefined }]);
  };

  const start = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          models: selected.map((m) => ({ id: m.id, name: m.name })),
          judgeModel: judge,
          temperature: Number(temperature),
          maxTokens: Number(maxTokens),
          reasoning,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? '실행을 시작하지 못했습니다.');
      setSelected([]);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {state && !state.hasKey && (
        <div className="notice">
          OPENROUTER_API_KEY가 없습니다. 프로젝트 폴더의 <code>.env.local</code>에 키를 넣고 서버를 다시 시작하세요.
        </div>
      )}

      <div className="panel">
        <div className="spread">
          <div className="grow">
            <label>평가할 모델 (여러 개 선택 가능)</label>
            <div className="row">
              <input className="grow" placeholder="모델 검색 (예: claude, gpt, gemini)" value={query} onChange={(e) => setQuery(e.target.value)} />
              {query.includes('/') && !filtered.some((m) => m.id === query.trim()) && <button onClick={addManual}>ID로 직접 추가</button>}
            </div>
            {modelError && <p className="error small">모델 목록 오류: {modelError}. 모델 ID를 직접 입력해 추가할 수 있습니다.</p>}
            <div className="modellist">
              {filtered.map((m) => {
                const on = selected.some((x) => x.id === m.id);
                return (
                  <div key={m.id} className={on ? 'sel' : ''} onClick={() => toggle(m)}>
                    <span>{on ? '✓ ' : ''}{m.name} <span className="muted small">{m.id}</span></span>
                    <span className="muted small" style={{ whiteSpace: 'nowrap' }}>
                      <span style={m.reasoning?.mandatory ? { color: 'var(--warn)' } : undefined}>{reasoningNote(m)}</span>
                      {reasoningNote(m) && price(m) ? ' · ' : ''}{price(m)}
                    </span>
                  </div>
                );
              })}
              {!filtered.length && <div className="muted">{models.length ? '검색 결과가 없습니다.' : '모델 목록을 불러오는 중…'}</div>}
            </div>
            <p className="muted small">오른쪽 금액은 100만 토큰당 입력 / 출력 가격(USD)입니다.</p>
          </div>

          <div style={{ width: 340 }}>
            <div className="field">
              <label>선택한 모델 {selected.length}개</label>
              <div className="row">
                {selected.map((m) => (
                  <span key={m.id} className="chip">{m.name}<button onClick={() => toggle(m)} aria-label="제거">×</button></span>
                ))}
                {!selected.length && <span className="muted">왼쪽 목록에서 고르세요.</span>}
              </div>
            </div>
            <div className="field">
              <label>심판 모델 (모든 실행에 같은 심판을 쓰세요)</label>
              <input style={{ width: '100%' }} list="judge-models" value={judge} onChange={(e) => setJudge(e.target.value)} placeholder="provider/model-id" />
              <datalist id="judge-models">{models.map((m) => <option key={m.id} value={m.id} />)}</datalist>
            </div>
            <div className="row">
              <div className="field">
                <label>temperature</label>
                <input style={{ width: 90 }} type="number" step="0.1" min="0" max="2" value={temperature} onChange={(e) => setTemperature(e.target.value)} />
              </div>
              <div className="field">
                <label>최대 토큰</label>
                <input style={{ width: 110 }} type="number" step="100" min="100" value={maxTokens} onChange={(e) => setMaxTokens(e.target.value)} />
              </div>
            </div>
            <div className="field">
              <label>추론(리즈닝)</label>
              <select value={reasoning} onChange={(e) => setReasoning(e.target.value as 'off' | 'default')}>
                <option value="off">끄기 (끌 수 없는 모델은 최소 단계)</option>
                <option value="default">모델 기본값</option>
              </select>
              {reasoning === 'off' && selected.some((m) => m.reasoning?.mandatory) && (
                <p className="small" style={{ color: 'var(--warn)', margin: '6px 0 0' }}>
                  추론을 끌 수 없는 모델: {selected.filter((m) => m.reasoning?.mandatory).map((m) => `${m.name} → ${m.reasoning?.efforts?.at(-1) ?? '기본값'}`).join(', ')}
                </p>
              )}
            </div>
            <button className="primary" disabled={busy || !selected.length || !judge.trim() || !state?.hasKey} onClick={start}>
              {busy ? '시작하는 중…' : `평가 시작${selected.length ? ` (${selected.length}개 모델)` : ''}`}
            </button>
            {state && (
              <p className="muted small">
                테스트셋 v{state.suiteVersion}: 케이스 {state.suite.cases}개, 체크 {state.suite.checks}개. 모델 하나당 생성 {state.suite.cases}회와 심판 호출 최대 {state.suite.cases}회가 나갑니다.
              </p>
            )}
            {error && <p className="error">{error}</p>}
          </div>
        </div>
      </div>

      <h2>실행 기록</h2>
      {!state ? (
        <p className="muted">불러오는 중…</p>
      ) : !state.runs.length ? (
        <div className="panel muted">아직 실행 기록이 없습니다.</div>
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr><th>#</th><th>모델</th><th>상태</th><th className="num">점수</th><th className="num">통과율</th><th className="num">비용</th><th>추론</th><th>심판</th><th>버전</th><th>시작</th></tr>
            </thead>
            <tbody>
              {state.runs.map((r) => {
                const live = r.status === 'running' || r.status === 'queued';
                return (
                  <tr key={r.id}>
                    <td className="muted">{r.id}</td>
                    <td><Link href={`/runs/${r.id}`}><b>{r.model_name}</b></Link><div className="muted small">{r.model_id}{r.prompt_price != null ? ` · ${fmtPrice(r.prompt_price, r.completion_price)}` : ''}</div></td>
                    <td>
                      <span className={`status-${r.status}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
                      {live && (
                        <>
                          <span className="muted small"> {r.done_cases}/{r.total_cases}</span>
                          <div className="bar"><i style={{ width: `${(r.done_cases / Math.max(r.total_cases, 1)) * 100}%` }} /></div>
                        </>
                      )}
                    </td>
                    <td className="num">{live ? '' : <><b>{r.score}</b> <span className="muted">/ {r.total}</span></>}</td>
                    <td className="num">{live ? '' : pct(r.score, r.total)}</td>
                    <td className="num">{r.cost_estimated && r.cost != null ? '≈' : ''}{fmtCost(r.cost)}</td>
                    <td className="small muted">{r.reasoning_label ?? '모델 기본값'}</td>
                    <td className="small muted">{r.judge_model}</td>
                    <td className="small muted">v{r.suite_version}{r.suite_version !== state.suiteVersion ? ' (이전)' : ''}</td>
                    <td className="small muted">{fmtDate(r.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
