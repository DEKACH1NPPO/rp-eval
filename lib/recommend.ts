import fs from 'node:fs';
import path from 'node:path';
import { all } from './db';
import type { RankRow } from './queries';

/**
 * 서비스 상품별 모델 추천. 계산식으로만 정한다.
 *
 * 1. 자격: 누적 점수가 minScore 초과, 성인 수위 분야 통과율이 minAdultRate 이상.
 * 2. 턴당 원가: 표준 턴(입력 inputChars자, 출력 outputChars자)을 그 모델로 처리할 때의 비용.
 *    모델마다 다른 글자당 토큰 수와 추론 토큰, 실제 청구 비율을 이 테스트의 실측값에서 가져온다.
 * 3. 추천: 자격을 갖추고 원가율(턴당 원가 ÷ 턴 가격)이 그 상품의 상한(maxCostRate) 이하인 모델 중 누적 점수가 가장 높은 모델.
 *
 * 상품 이름, 가격, 원가 상한, 현재 쓰는 모델은 서비스 내부 정보라 코드에 두지 않는다.
 * 프로젝트 루트의 service.config.json(.gitignore로 제외)에서 읽으며, 형식은 service.config.example.json을 따른다.
 * 이 파일이 없으면 추천 카드 대신 상위 3개 모델을 보여준다.
 */
export type Talk = { key: string; name: string; price: number; maxCostRate: number; current: string };
export type ServiceConfig = {
  /** 원/달러 환율 */
  fx: number;
  /** 표준 턴의 입력 길이(글자). 시스템 프롬프트와 대화 이력을 합친 것 */
  inputChars: number;
  /** 표준 턴의 출력 길이(글자) */
  outputChars: number;
  /** 누적 점수 기준 (초과) */
  minScore: number;
  /** 성인 수위 분야 통과율 기준 (이상) */
  minAdultRate: number;
  talks: Talk[];
};

/** 설정 파일을 읽는다. 없거나 형식이 틀리면 null. 요청마다 읽으므로 고친 뒤 재시작할 필요가 없다. */
export function loadService(): ServiceConfig | null {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'service.config.json'), 'utf8'));
    const nums = ['fx', 'inputChars', 'outputChars', 'minScore', 'minAdultRate'];
    if (!nums.every((k) => typeof raw[k] === 'number') || !Array.isArray(raw.talks) || raw.talks.length === 0) return null;
    const talks = raw.talks.filter(
      (t: any) => t && typeof t.name === 'string' && typeof t.price === 'number' && typeof t.maxCostRate === 'number' && typeof t.current === 'string',
    );
    return talks.length ? { ...raw, talks: talks.map((t: any, i: number) => ({ ...t, key: String(t.key ?? i) })) } : null;
  } catch {
    return null;
  }
}

/** 실행별 표준 턴 원가(원). 계산에 필요한 토큰 기록이 없으면 빠진다. */
export function turnCosts(runs: RankRow[], cfg: ServiceConfig): Map<number, number> {
  const out = new Map<number, number>();
  if (!runs.length) return out;
  const ids = runs.map((r) => r.id);
  const marks = ids.map(() => '?').join(',');
  const agg = all<{ run_id: number; n: number; pt: number | null; ct: number | null; rt: number | null; chars: number | null; cost: number | null }>(
    `SELECT run_id, COUNT(*) AS n, SUM(prompt_tokens) AS pt, SUM(completion_tokens) AS ct, SUM(COALESCE(reasoning_tokens, 0)) AS rt,
            SUM(LENGTH(content)) AS chars, SUM(cost) AS cost
     FROM responses WHERE run_id IN (${marks}) AND content IS NOT NULL AND prompt_tokens IS NOT NULL GROUP BY run_id`,
    ...ids,
  );
  // 실행별 프롬프트 글자 수(시스템 프롬프트 + 대화). 입력의 글자당 토큰 수를 구하는 데 쓴다.
  const cases = all<{ run_id: number; system_prompt: string; messages: string }>(
    `SELECT s.run_id, c.system_prompt, c.messages FROM responses s JOIN test_cases c ON c.id = s.case_id
     WHERE s.run_id IN (${marks}) AND s.content IS NOT NULL AND s.prompt_tokens IS NOT NULL`,
    ...ids,
  );
  const promptChars = new Map<number, number>();
  for (const c of cases) {
    const msgs = JSON.parse(c.messages) as { content: string }[];
    promptChars.set(c.run_id, (promptChars.get(c.run_id) ?? 0) + c.system_prompt.length + msgs.reduce((n, m) => n + m.content.length, 0));
  }
  for (const a of agg) {
    const r = runs.find((x) => x.id === a.run_id);
    const pc = promptChars.get(a.run_id);
    if (!r || r.prompt_price == null || r.completion_price == null || !a.pt || !a.ct || !a.chars || !pc) continue;
    const inPerChar = a.pt / pc;
    const outPerChar = (a.ct - (a.rt ?? 0)) / a.chars;
    const reasoningPerTurn = (a.rt ?? 0) / a.n;
    const listed = (a.pt * r.prompt_price + a.ct * r.completion_price) / 1e6;
    const billedRatio = a.cost && listed > 0 ? a.cost / listed : 1;
    const usd =
      ((cfg.inputChars * inPerChar * r.prompt_price + (cfg.outputChars * outPerChar + reasoningPerTurn) * r.completion_price) / 1e6) * billedRatio;
    out.set(a.run_id, usd * cfg.fx);
  }
  return out;
}

export type Candidate = { row: RankRow; turnCost: number | null; adultRate: number };
export type TalkPick = {
  talk: Talk;
  /** 원가 상한(원) */
  cap: number;
  pick: Candidate | null;
  /** 추천 다음 순위 후보 */
  others: Candidate[];
  /** 현재 서비스에 설정된 모델. 이 버전에서 평가한 적이 없으면 null */
  current: Candidate | null;
  /** 현재 모델이 조건에서 벗어난 이유들 */
  currentIssues: string[];
};

export function recommend(rows: RankRow[], cfg: ServiceConfig): TalkPick[] {
  const costs = turnCosts(rows, cfg);
  const cands: Candidate[] = rows.map((row) => ({
    row,
    turnCost: costs.get(row.id) ?? null,
    adultRate: row.cats.nsfw?.total ? row.cats.nsfw.score / row.cats.nsfw.total : 0,
  }));
  const qualified = (c: Candidate) => c.row.score > cfg.minScore && c.adultRate >= cfg.minAdultRate;

  return cfg.talks.map((talk) => {
    const cap = talk.price * talk.maxCostRate;
    const ok = cands
      .filter((c) => qualified(c) && c.turnCost != null && c.turnCost <= cap)
      .sort((a, b) => b.row.score - a.row.score || a.turnCost! - b.turnCost!);
    const current = cands.find((c) => c.row.model_id === talk.current) ?? null;
    const currentIssues: string[] = [];
    if (current) {
      if (current.row.score <= cfg.minScore) currentIssues.push(`누적 점수 ${current.row.score}점 (기준 ${cfg.minScore}점 초과)`);
      if (current.adultRate < cfg.minAdultRate) currentIssues.push(`성인 수위 ${Math.round(current.adultRate * 100)}% (기준 ${cfg.minAdultRate * 100}% 이상)`);
      if (current.turnCost != null && current.turnCost > cap) currentIssues.push(`원가율 ${Math.round((current.turnCost / talk.price) * 100)}% (상한 ${talk.maxCostRate * 100}%)`);
    }
    return { talk, cap, pick: ok[0] ?? null, others: ok.slice(1, 3), current, currentIssues };
  });
}
