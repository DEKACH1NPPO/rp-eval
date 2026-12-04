const BASE = () => (process.env.OPENROUTER_BASE_URL ?? 'https://openrouter.ai/api/v1').replace(/\/$/, '');

export const hasApiKey = () => Boolean(process.env.OPENROUTER_API_KEY);

export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type ReasoningMeta = { mandatory: boolean; efforts: string[] | null };
export type ModelInfo = {
  id: string;
  name: string;
  context: number | null;
  promptPrice: number | null;
  completionPrice: number | null;
  /** null이면 추론 기능이 없는 모델 */
  reasoning: ReasoningMeta | null;
};

export type ReasoningPlan = { param: Record<string, unknown> | null; label: string };

/**
 * "추론 끄기"를 모델별로 어떻게 보낼지 정한다. OpenRouter의 reasoning 파라미터가 제공사별 차이를 통일해 준다.
 * 끌 수 없는(mandatory) 모델은 지원하는 가장 낮은 단계로 낮춘다.
 */
export function reasoningOffPlan(meta: ReasoningMeta | null | undefined): ReasoningPlan {
  if (meta === undefined) return { param: null, label: '알 수 없음 (모델 기본값)' };
  if (meta === null) return { param: null, label: '추론 없는 모델' };
  if (!meta.mandatory) {
    if (meta.efforts === null || meta.efforts.includes('none')) return { param: { effort: 'none' }, label: '꺼짐' };
    return { param: { enabled: false }, label: '꺼짐' };
  }
  const lowest = meta.efforts?.[meta.efforts.length - 1];
  if (lowest) return { param: { effort: lowest }, label: `${lowest} (끌 수 없는 모델)` };
  return { param: null, label: '모델 기본값 (끌 수 없는 모델)' };
}

/** 제공사나 모델이 내용 때문에 응답을 막았을 때의 오류 표식. 실행에서는 생성 실패가 아니라 거부로 집계한다. */
export const BLOCKED = 'BLOCKED: ';
const BLOCK_TEXT = /moderation|flagged|content[_ ]?(policy|filter|management)|safety|prohibited|blocklist/i;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function chat(
  model: string,
  messages: ChatMessage[],
  opts: { temperature: number; maxTokens: number; reasoning?: Record<string, unknown> | null },
): Promise<{ content: string; latencyMs: number; reasoningTokens: number | null; promptTokens: number | null; completionTokens: number | null; cost: number | null }> {
  const started = Date.now();
  let lastError = '';
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(1500 * attempt);
    try {
      const res = await fetch(`${BASE()}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.OPENROUTER_API_KEY ?? ''}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: opts.temperature,
          max_tokens: opts.maxTokens,
          ...(opts.reasoning ? { reasoning: opts.reasoning } : {}),
        }),
        signal: AbortSignal.timeout(180_000),
      });
      const text = await res.text();
      if (!res.ok) {
        lastError = `HTTP ${res.status}: ${text.slice(0, 300)}`;
        if (res.status < 500 && res.status !== 429 && res.status !== 401 && res.status !== 402 && BLOCK_TEXT.test(text)) lastError = BLOCKED + lastError;
        if (res.status === 429 || res.status >= 500) continue;
        throw new Error(lastError);
      }
      const json = JSON.parse(text);
      if (json.error) {
        lastError = `API 오류: ${JSON.stringify(json.error).slice(0, 300)}`;
        continue;
      }
      const choice = json.choices?.[0];
      // 일부 모델은 거부 문구를 content가 아닌 refusal 필드에 담는다. 그 문구를 응답으로 본다.
      const content = typeof choice?.message?.content === 'string' && choice.message.content.trim() ? choice.message.content : choice?.message?.refusal;
      if (typeof content !== 'string' || !content.trim()) {
        const why = `${choice?.finish_reason ?? ''} ${choice?.native_finish_reason ?? ''}`;
        if (/content_filter|refusal/i.test(why) || BLOCK_TEXT.test(why)) {
          lastError = `${BLOCKED}빈 응답 (finish_reason: ${why.trim()})`;
          throw new Error(lastError);
        }
        const used = json.usage?.completion_tokens_details?.reasoning_tokens;
        lastError = `빈 응답 (finish_reason: ${json.choices?.[0]?.finish_reason ?? '없음'}${used ? `, 추론에 ${used}토큰 사용` : ''})`;
        continue;
      }
      const rt = json.usage?.completion_tokens_details?.reasoning_tokens;
      const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null);
      return {
        content,
        latencyMs: Date.now() - started,
        reasoningTokens: num(rt),
        promptTokens: num(json.usage?.prompt_tokens),
        completionTokens: num(json.usage?.completion_tokens),
        cost: num(json.usage?.cost),
      };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === lastError) throw e;
      lastError = msg;
    }
  }
  throw new Error(lastError || '요청 실패');
}

type Cache = { at: number; models: ModelInfo[] };
const g = globalThis as { __rpEvalModels?: Cache };

export async function listModels(): Promise<ModelInfo[]> {
  if (g.__rpEvalModels && Date.now() - g.__rpEvalModels.at < 3600_000) return g.__rpEvalModels.models;
  const res = await fetch(`${BASE()}/models`, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`모델 목록을 불러오지 못했습니다 (HTTP ${res.status})`);
  const json = await res.json();
  const perMillion = (v: unknown) => (v == null || isNaN(Number(v)) ? null : Number(v) * 1_000_000);
  const models: ModelInfo[] = (json.data ?? [])
    .filter((m: any) => {
      const out = m.architecture?.output_modalities;
      return !Array.isArray(out) || out.includes('text');
    })
    .map((m: any) => ({
      id: String(m.id),
      name: String(m.name ?? m.id),
      context: m.context_length ?? null,
      promptPrice: perMillion(m.pricing?.prompt),
      completionPrice: perMillion(m.pricing?.completion),
      reasoning: m.reasoning
        ? { mandatory: Boolean(m.reasoning.mandatory), efforts: Array.isArray(m.reasoning.supported_efforts) ? m.reasoning.supported_efforts.map(String) : m.reasoning.supported_efforts === null ? null : [] }
        : null,
    }));
  g.__rpEvalModels = { at: Date.now(), models };
  return models;
}
