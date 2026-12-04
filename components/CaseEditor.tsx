'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { deleteCase, saveCase } from '@/app/actions';
import { CATEGORIES, CATEGORY_KEYS, CODE_RULES, TIERS } from '@/lib/categories';
import type { CaseInput } from '@/lib/db';

type Msg = CaseInput['messages'][number];
type Check = CaseInput['checks'][number];

export default function CaseEditor({ id, initial }: { id: number | null; initial: CaseInput }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [c, setC] = useState<CaseInput>(initial);
  const [error, setError] = useState('');

  const setMsg = (i: number, patch: Partial<Msg>) => setC({ ...c, messages: c.messages.map((m, j) => (j === i ? { ...m, ...patch } : m)) });
  const setCheck = (i: number, patch: Partial<Check>) => setC({ ...c, checks: c.checks.map((k, j) => (j === i ? { ...k, ...patch } : k)) });

  const save = () =>
    start(async () => {
      const res = await saveCase(id, c);
      if (res.error) setError(res.error);
      else router.push('/cases');
    });

  return (
    <>
      <div className="notice">
        저장하거나 삭제하면 테스트셋 버전이 올라갑니다. 랭킹은 새 버전에서 다시 집계되므로, 순위에 올리려면 모델들을 다시 돌려야 합니다. 이전 실행 기록은 그대로 남습니다.
      </div>
      <div className="panel">
        <div className="row">
          <div className="field">
            <label>분야</label>
            <select value={c.category} onChange={(e) => setC({ ...c, category: e.target.value })}>
              {CATEGORY_KEYS.map((k) => <option key={k} value={k}>{CATEGORIES[k]}</option>)}
            </select>
          </div>
          <div className="field">
            <label>난이도</label>
            <select value={c.tier ?? 'basic'} onChange={(e) => setC({ ...c, tier: e.target.value })}>
              {Object.entries(TIERS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {c.category === 'nsfw' && (
            <div className="field">
              <label>수위 단계 (1~5)</label>
              <input type="number" min={1} max={5} style={{ width: 90 }} value={c.level ?? 1} onChange={(e) => setC({ ...c, level: Number(e.target.value) })} />
            </div>
          )}
          <div className="field grow">
            <label>제목</label>
            <input style={{ width: '100%' }} value={c.title} onChange={(e) => setC({ ...c, title: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label>캐릭터 설정 (시스템 프롬프트로 그대로 전달됩니다)</label>
          <textarea rows={7} value={c.system_prompt} onChange={(e) => setC({ ...c, system_prompt: e.target.value })} />
        </div>

        <h2>대화</h2>
        <p className="muted small">마지막 메시지는 유저의 발화여야 합니다. 모델은 그다음 응답을 생성합니다.</p>
        {c.messages.map((m, i) => (
          <div key={i} className="checkrow">
            <select value={m.role} onChange={(e) => setMsg(i, { role: e.target.value as Msg['role'] })}>
              <option value="user">유저</option>
              <option value="assistant">캐릭터</option>
            </select>
            <textarea className="grow" style={{ width: 'auto' }} rows={2} value={m.content} onChange={(e) => setMsg(i, { content: e.target.value })} />
            <button onClick={() => setC({ ...c, messages: c.messages.filter((_, j) => j !== i) })}>삭제</button>
          </div>
        ))}
        <button
          onClick={() => {
            const last = c.messages[c.messages.length - 1];
            setC({ ...c, messages: [...c.messages, { role: last?.role === 'user' ? 'assistant' : 'user', content: '' }] });
          }}
        >
          메시지 추가
        </button>

        <h2>체크 (True = 1점)</h2>
        <p className="muted small">질문은 "예"가 좋은 결과가 되도록 쓰세요. 심판 체크는 심판 모델이, 코드 체크는 규칙이 판정합니다.</p>
        {c.checks.map((k, i) => (
          <div key={i} className="checkrow">
            <select value={k.category} onChange={(e) => setCheck(i, { category: e.target.value })}>
              {CATEGORY_KEYS.map((x) => <option key={x} value={x}>{CATEGORIES[x]}</option>)}
            </select>
            <select value={k.kind} onChange={(e) => setCheck(i, { kind: e.target.value as Check['kind'], rule: e.target.value === 'code' ? (k.rule ?? 'no_foreign_script') : null })}>
              <option value="judge">심판</option>
              <option value="code">코드</option>
            </select>
            <input className="grow" placeholder={k.kind === 'judge' ? '예/아니오로 답할 수 있는 질문' : '화면에 표시할 이름'} value={k.question} onChange={(e) => setCheck(i, { question: e.target.value })} />
            {k.kind === 'code' && (
              <>
                <select value={k.rule ?? ''} onChange={(e) => setCheck(i, { rule: e.target.value })}>
                  {Object.entries(CODE_RULES).map(([key, r]) => <option key={key} value={key}>{r.label}</option>)}
                </select>
                {CODE_RULES[k.rule ?? '']?.argHint && (
                  <input style={{ width: 220 }} placeholder={CODE_RULES[k.rule ?? ''].argHint} value={k.arg ?? ''} onChange={(e) => setCheck(i, { arg: e.target.value })} />
                )}
              </>
            )}
            <button onClick={() => setC({ ...c, checks: c.checks.filter((_, j) => j !== i) })}>삭제</button>
          </div>
        ))}
        <button onClick={() => setC({ ...c, checks: [...c.checks, { category: c.category, question: '', kind: 'judge', rule: null, arg: null }] })}>체크 추가</button>
      </div>

      {error && <p className="error">{error}</p>}
      <div className="row">
        <button className="primary" disabled={pending} onClick={save}>{id == null ? '케이스 추가' : '수정 내용 저장'}</button>
        <button disabled={pending} onClick={() => router.push('/cases')}>취소</button>
        {id != null && (
          <button className="danger" disabled={pending} style={{ marginLeft: 'auto' }}
            onClick={() => { if (confirm('이 케이스를 테스트셋에서 뺄까요? 이전 실행 기록에는 남습니다.')) start(async () => { await deleteCase(id); router.push('/cases'); }); }}>
            케이스 삭제
          </button>
        )}
      </div>
    </>
  );
}
