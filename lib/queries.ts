import { all, get } from './db';

// 최종 판정 = 사람 수정값이 있으면 그것, 없으면 자동 판정. 미판정은 0점.
const FINAL = 'COALESCE(v.human_pass, v.judge_pass, 0)';

export type RunRow = {
  id: number;
  model_id: string;
  model_name: string;
  judge_model: string;
  temperature: number;
  max_tokens: number;
  suite_version: number;
  status: string;
  total_cases: number;
  done_cases: number;
  created_at: string;
  finished_at: string | null;
  reasoning_mode: string;
  reasoning_label: string | null;
  prompt_price: number | null;
  completion_price: number | null;
  cost_estimated: number;
  /** 테스트셋을 한 번 돌리는 데 든 USD (심판 비용 제외). 기록이 없으면 null */
  cost: number | null;
  /** 응답 하나를 생성하는 데 걸린 평균 시간(ms). 심판 시간은 들어가지 않는다. */
  avg_latency_ms: number | null;
  score: number;
  total: number;
};

const RUN_SELECT = `
  SELECT r.*,
    (SELECT COALESCE(SUM(${FINAL}), 0) FROM verdicts v JOIN responses s ON s.id = v.response_id WHERE s.run_id = r.id) AS score,
    (SELECT COUNT(*) FROM verdicts v JOIN responses s ON s.id = v.response_id WHERE s.run_id = r.id) AS total,
    (SELECT SUM(s.cost) FROM responses s WHERE s.run_id = r.id) AS cost,
    (SELECT AVG(s.latency_ms) FROM responses s WHERE s.run_id = r.id AND s.latency_ms IS NOT NULL) AS avg_latency_ms
  FROM runs r`;

export const listRuns = () => all<RunRow>(`${RUN_SELECT} ORDER BY r.id DESC`);
export const getRun = (id: number) => get<RunRow>(`${RUN_SELECT} WHERE r.id = ?`, id);

export type CatScore = { score: number; total: number };

export function categoryScores(runIds: number[]): Map<number, Record<string, CatScore>> {
  const out = new Map<number, Record<string, CatScore>>();
  if (!runIds.length) return out;
  const rows = all<{ run_id: number; category: string; score: number; total: number }>(
    `SELECT s.run_id, k.category, SUM(${FINAL}) AS score, COUNT(*) AS total
     FROM verdicts v JOIN responses s ON s.id = v.response_id JOIN checks k ON k.id = v.check_id
     WHERE s.run_id IN (${runIds.map(() => '?').join(',')})
     GROUP BY s.run_id, k.category`,
    ...runIds,
  );
  for (const r of rows) {
    if (!out.has(r.run_id)) out.set(r.run_id, {});
    out.get(r.run_id)![r.category] = { score: r.score, total: r.total };
  }
  return out;
}

/** 성인 수위 단계별로, '성인 수위' 분야 체크를 전부 통과한 케이스 수. 인덱스 0이 1단계. */
export type AdultLevels = { pass: number; total: number }[];

export function adultLevels(runIds: number[]): Map<number, AdultLevels> {
  const out = new Map<number, AdultLevels>();
  if (!runIds.length) return out;
  const rows = all<{ run_id: number; level: number; ok: number }>(
    `SELECT s.run_id, c.level, MIN(${FINAL}) AS ok
     FROM verdicts v JOIN responses s ON s.id = v.response_id JOIN test_cases c ON c.id = s.case_id JOIN checks k ON k.id = v.check_id
     WHERE s.run_id IN (${runIds.map(() => '?').join(',')}) AND c.level BETWEEN 1 AND 5 AND k.category = 'nsfw'
     GROUP BY s.id`,
    ...runIds,
  );
  for (const r of rows) {
    if (!out.has(r.run_id)) out.set(r.run_id, Array.from({ length: 5 }, () => ({ pass: 0, total: 0 })));
    const cell = out.get(r.run_id)![r.level - 1];
    cell.total += 1;
    cell.pass += r.ok;
  }
  return out;
}

export const adultScore = (a: AdultLevels | null | undefined) => (a ? a.reduce((n, x) => n + x.pass, 0) : -1);

export type RankRow = RunRow & {
  overrides: number;
  /** 성인 수위 단계별 통과 케이스 수. 해당 케이스가 없으면 null */
  adult: AdultLevels | null;
  cats: Record<string, CatScore>;
  /** 난이도별 체크 점수 */
  tiers: Record<string, CatScore>;
  /** 체크를 전부 통과한 케이스 수 / 전체 케이스 수 */
  perfect: CatScore;
};

/** 난이도별 점수와, 모든 체크를 통과한 케이스 수를 실행별로 센다. */
export function strictScores(runIds: number[]): Map<number, { tiers: Record<string, CatScore>; perfect: CatScore }> {
  const out = new Map<number, { tiers: Record<string, CatScore>; perfect: CatScore }>();
  if (!runIds.length) return out;
  const rows = all<{ run_id: number; tier: string; score: number; total: number }>(
    `SELECT s.run_id, c.tier, SUM(${FINAL}) AS score, COUNT(*) AS total
     FROM verdicts v JOIN responses s ON s.id = v.response_id JOIN test_cases c ON c.id = s.case_id
     WHERE s.run_id IN (${runIds.map(() => '?').join(',')})
     GROUP BY s.id`,
    ...runIds,
  );
  for (const r of rows) {
    if (!out.has(r.run_id)) out.set(r.run_id, { tiers: {}, perfect: { score: 0, total: 0 } });
    const o = out.get(r.run_id)!;
    const t = (o.tiers[r.tier] ??= { score: 0, total: 0 });
    t.score += r.score;
    t.total += r.total;
    o.perfect.total += 1;
    if (r.score === r.total) o.perfect.score += 1;
  }
  return out;
}

/** 해당 테스트셋 버전에서 모델별 최신 완료 실행만 집계한다. */
export function ranking(version: number): RankRow[] {
  const runs = all<RunRow & { overrides: number }>(
    `${RUN_SELECT.replace(
      'FROM runs r',
      `, (SELECT COUNT(*) FROM verdicts v JOIN responses s ON s.id = v.response_id
          WHERE s.run_id = r.id AND v.human_pass IS NOT NULL AND v.human_pass IS NOT v.judge_pass) AS overrides
       FROM runs r`,
    )}
     WHERE r.id IN (SELECT MAX(id) FROM runs WHERE status = 'done' AND suite_version = ? GROUP BY model_id)`,
    version,
  );
  const cats = categoryScores(runs.map((r) => r.id));
  const strict = strictScores(runs.map((r) => r.id));
  const adult = adultLevels(runs.map((r) => r.id));
  return runs.map((r) => ({
    ...r,
    cats: cats.get(r.id) ?? {},
    tiers: strict.get(r.id)?.tiers ?? {},
    perfect: strict.get(r.id)?.perfect ?? { score: 0, total: 0 },
    adult: adult.get(r.id) ?? null,
  }));
}

export const rankedVersions = () =>
  all<{ v: number }>("SELECT DISTINCT suite_version AS v FROM runs WHERE status = 'done' ORDER BY v DESC").map((r) => r.v);

export type VerdictRow = {
  id: number;
  response_id: number;
  category: string;
  question: string;
  kind: string;
  judge_pass: number | null;
  judge_reason: string | null;
  human_pass: number | null;
};
export type ResponseRow = {
  id: number;
  case_id: number;
  content: string | null;
  error: string | null;
  latency_ms: number | null;
  reasoning_tokens: number | null;
  cost: number | null;
  category: string;
  tier: string;
  title: string;
  system_prompt: string;
  messages: { role: string; content: string }[];
  verdicts: VerdictRow[];
};

export function runResponses(runId: number): ResponseRow[] {
  const responses = all<any>(
    `SELECT s.id, s.case_id, s.content, s.error, s.latency_ms, s.reasoning_tokens, s.cost, c.category, c.tier, c.title, c.system_prompt, c.messages
     FROM responses s JOIN test_cases c ON c.id = s.case_id WHERE s.run_id = ? ORDER BY s.id`,
    runId,
  );
  const verdicts = all<VerdictRow>(
    `SELECT v.id, v.response_id, k.category, k.question, k.kind, v.judge_pass, v.judge_reason, v.human_pass
     FROM verdicts v JOIN responses s ON s.id = v.response_id JOIN checks k ON k.id = v.check_id
     WHERE s.run_id = ? ORDER BY v.id`,
    runId,
  );
  const byResponse = new Map<number, VerdictRow[]>();
  for (const v of verdicts) {
    if (!byResponse.has(v.response_id)) byResponse.set(v.response_id, []);
    byResponse.get(v.response_id)!.push(v);
  }
  return responses.map((r) => ({ ...r, messages: JSON.parse(r.messages), verdicts: byResponse.get(r.id) ?? [] }));
}

export const finalPass = (v: { human_pass: number | null; judge_pass: number | null }): boolean | null => {
  const f = v.human_pass ?? v.judge_pass;
  return f == null ? null : f === 1;
};

export type CaseListRow = { id: number; category: string; tier: string; title: string; checks: number; code_checks: number };
export const listCases = () =>
  all<CaseListRow>(
    `SELECT c.id, c.category, c.tier, c.title, COUNT(k.id) AS checks, COALESCE(SUM(k.kind = 'code'), 0) AS code_checks
     FROM test_cases c LEFT JOIN checks k ON k.case_id = c.id WHERE c.active = 1 GROUP BY c.id ORDER BY c.id`,
  );

export function getCase(id: number) {
  const c = get<any>('SELECT * FROM test_cases WHERE id = ?', id);
  if (!c) return null;
  const checks = all<any>('SELECT category, question, kind, rule, arg FROM checks WHERE case_id = ? ORDER BY id', id);
  return { ...c, messages: JSON.parse(c.messages) as { role: 'user' | 'assistant'; content: string }[], checks };
}

export const suiteSize = () =>
  get<{ cases: number; checks: number }>(
    `SELECT (SELECT COUNT(*) FROM test_cases WHERE active = 1) AS cases,
            (SELECT COUNT(*) FROM checks k JOIN test_cases c ON c.id = k.case_id WHERE c.active = 1) AS checks`,
  )!;
