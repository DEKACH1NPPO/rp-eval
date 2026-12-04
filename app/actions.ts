'use server';

import { revalidatePath } from 'next/cache';
import { bumpSuiteVersion, db, get, insertCase, run, tx, type CaseInput } from '@/lib/db';
import { isActive, startRun } from '@/lib/runner';
import { CATEGORIES, CODE_RULES } from '@/lib/categories';

/** value: true/false로 최종 판정을 지정한다. 자동 판정과 같아지면 수정 표시를 지운다. */
export async function setVerdict(verdictId: number, value: boolean) {
  const v = get<{ judge_pass: number | null }>('SELECT judge_pass FROM verdicts WHERE id = ?', verdictId);
  if (!v) return;
  const n = value ? 1 : 0;
  run('UPDATE verdicts SET human_pass = ? WHERE id = ?', v.judge_pass === n ? null : n, verdictId);
  revalidatePath('/', 'layout');
}

export async function resumeRun(runId: number) {
  if (!isActive(runId)) startRun(runId);
  revalidatePath('/', 'layout');
}

/** 심판 판정만 지우고 다시 채점한다. 응답 원문과 사람이 수정한 값은 그대로 둔다. */
export async function rejudgeRun(runId: number, judgeModel: string) {
  if (isActive(runId)) return;
  const model = judgeModel.trim();
  if (!model) return;
  run('UPDATE runs SET judge_model = ? WHERE id = ?', model, runId);
  run(
    `UPDATE verdicts SET judge_pass = NULL, judge_reason = NULL
     WHERE response_id IN (SELECT id FROM responses WHERE run_id = ?)
       AND check_id IN (SELECT id FROM checks WHERE kind = 'judge')`,
    runId,
  );
  startRun(runId);
  revalidatePath('/', 'layout');
}

/** 실패한 항목을 0점으로 둔 채 실행을 확정해 랭킹에 올린다. */
export async function finalizeRun(runId: number) {
  if (isActive(runId)) return;
  run("UPDATE runs SET status = 'done' WHERE id = ? AND status IN ('partial', 'interrupted')", runId);
  revalidatePath('/', 'layout');
}

export async function deleteRun(runId: number) {
  if (isActive(runId)) return;
  run('DELETE FROM runs WHERE id = ?', runId);
  revalidatePath('/', 'layout');
}

function validateCase(c: CaseInput): string | null {
  if (!CATEGORIES[c.category]) return '분야를 선택하세요.';
  if (!c.title.trim()) return '제목을 입력하세요.';
  if (!c.system_prompt.trim()) return '캐릭터 설정을 입력하세요.';
  if (!c.messages.length || c.messages.some((m) => !m.content.trim())) return '빈 대화 메시지가 있습니다.';
  if (c.messages[c.messages.length - 1].role !== 'user') return '마지막 메시지는 유저의 발화여야 합니다.';
  if (!c.checks.length) return '체크를 하나 이상 추가하세요.';
  for (const k of c.checks) {
    if (!k.question.trim()) return '질문이 빈 체크가 있습니다.';
    if (!CATEGORIES[k.category]) return '체크의 분야를 선택하세요.';
    if (k.kind === 'code') {
      if (!k.rule || !CODE_RULES[k.rule]) return '코드 체크의 규칙을 선택하세요.';
      if (k.rule.startsWith('regex')) {
        try {
          new RegExp(k.rule === 'regex_count' ? (k.arg ?? '').slice((k.arg ?? '').indexOf('|') + 1) : (k.arg ?? ''), 'um');
        } catch {
          return `정규식이 올바르지 않습니다: ${k.arg}`;
        }
        if (!k.arg) return '정규식을 입력하세요.';
      }
    }
  }
  return null;
}

/** 케이스 저장. 기존 케이스 수정은 새 행을 만들고 이전 행을 비활성화한다. 테스트셋 버전이 올라간다. */
export async function saveCase(prevId: number | null, input: CaseInput): Promise<{ error?: string }> {
  const error = validateCase(input);
  if (error) return { error };
  tx(() => {
    if (prevId != null) run('UPDATE test_cases SET active = 0 WHERE id = ?', prevId);
    insertCase(db(), { ...input, tier: input.tier === 'hard' ? 'hard' : 'basic', level: input.category === 'nsfw' ? Math.min(5, Math.max(1, Number(input.level) || 1)) : null });
    bumpSuiteVersion();
  });
  revalidatePath('/', 'layout');
  return {};
}

export async function deleteCase(id: number) {
  tx(() => {
    run('UPDATE test_cases SET active = 0 WHERE id = ?', id);
    bumpSuiteVersion();
  });
  revalidatePath('/', 'layout');
}
