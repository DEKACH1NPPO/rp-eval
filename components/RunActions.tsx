'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { deleteRun, finalizeRun, rejudgeRun, resumeRun } from '@/app/actions';

export default function RunActions({ id, status, judgeModel, gaps }: { id: number; status: string; judgeModel: string; gaps: number }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [judge, setJudge] = useState(judgeModel);
  const live = status === 'running' || status === 'queued';

  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => router.refresh(), 2500);
    return () => clearInterval(t);
  }, [live, router]);

  const act = (fn: () => Promise<unknown>, after?: () => void) => start(async () => { await fn(); after ? after() : router.refresh(); });

  if (live) return <span className="muted">실행 중에는 작업을 바꿀 수 없습니다. 화면은 자동으로 갱신됩니다.</span>;
  return (
    <div className="row">
      {(status === 'partial' || status === 'interrupted') && (
        <>
          <button className="primary" disabled={pending} onClick={() => act(() => resumeRun(id))}>빠진 항목 {gaps}개 다시 시도</button>
          <button disabled={pending} title="실패한 항목을 0점으로 두고 랭킹에 올립니다" onClick={() => act(() => finalizeRun(id))}>이대로 확정</button>
        </>
      )}
      <input value={judge} onChange={(e) => setJudge(e.target.value)} style={{ width: 240 }} aria-label="심판 모델" />
      <button disabled={pending || !judge.trim()} title="응답은 그대로 두고 심판 판정만 다시 합니다. 사람이 수정한 값은 유지됩니다."
        onClick={() => { if (confirm('심판 판정을 지우고 다시 채점할까요? 사람이 수정한 값은 유지됩니다.')) act(() => rejudgeRun(id, judge)); }}>
        이 심판으로 재판정
      </button>
      <button className="danger" disabled={pending}
        onClick={() => { if (confirm('이 실행 기록을 삭제할까요? 되돌릴 수 없습니다.')) act(() => deleteRun(id), () => router.push('/runs')); }}>
        삭제
      </button>
    </div>
  );
}
