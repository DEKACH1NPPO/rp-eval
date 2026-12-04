/** "Google: Gemini 3 Flash"처럼 제공사가 앞에 붙은 이름에서 모델 이름만 남긴다. */
export const shortName = (name: string) => name.replace(/^[^:]+:\s+/, '');

export const pct = (score: number, total: number) => (total ? `${Math.round((score / total) * 100)}%` : '–');

/** 100만 토큰당 입력/출력 가격 */
export const fmtPrice = (p: number | null, c: number | null) =>
  p == null || c == null ? '' : `$${+p.toFixed(2)} / $${+c.toFixed(2)}`;

export const fmtCost = (usd: number | null) => (usd == null ? '–' : usd >= 10 ? `$${usd.toFixed(1)}` : usd >= 0.1 ? `$${usd.toFixed(2)}` : `$${usd.toFixed(3)}`);

/** 가성비: 1달러당 점수 */
export const valueOf = (score: number, cost: number | null) => (cost && cost > 0 ? score / cost : null);
export const fmtValue = (v: number | null) => (v == null ? '–' : v >= 100 ? Math.round(v).toLocaleString('en-US') : v.toFixed(1));

export const fmtSeconds = (ms: number | null) => (ms == null ? '–' : `${(ms / 1000).toFixed(1)}초`);

export const fmtDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

export const STATUS_LABEL: Record<string, string> = {
  queued: '대기 중',
  running: '실행 중',
  done: '완료',
  partial: '일부 실패',
  interrupted: '중단됨',
};

/** 통과율에 따른 셀 배경색 */
export const rateTint = (score: number, total: number) => {
  if (!total) return undefined;
  const rate = score / total;
  const color = rate >= 0.5 ? 'var(--ok)' : 'var(--no)';
  const strength = Math.round(Math.abs(rate - 0.5) * 2 * 20);
  return `color-mix(in srgb, ${color} ${strength}%, transparent)`;
};
