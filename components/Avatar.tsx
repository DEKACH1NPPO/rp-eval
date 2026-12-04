// 제공사 이름의 첫 글자로 만든 표식. 로고 대신 쓴다.
const TONES: Record<string, string> = {
  anthropic: '#e0a383', openai: '#8fd3b6', google: '#8ab4f8', deepseek: '#93a5ff', 'x-ai': '#d4d4d8',
  meta: '#7cc0ff', 'meta-llama': '#7cc0ff', mistralai: '#fbb26a', qwen: '#c4a7ff', minimax: '#ff9db1', moonshotai: '#9be3e6',
};
const FALLBACK = ['#a5b4fc', '#f0abfc', '#fde68a', '#86efac', '#7dd3fc', '#fca5a5', '#c4b5fd'];

export const provider = (modelId: string) => modelId.replace(/^~/, '').split('/')[0] || modelId;

export default function Avatar({ modelId, small }: { modelId: string; small?: boolean }) {
  const p = provider(modelId);
  const hash = [...p].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
  return (
    <span className={`avatar${small ? ' sm' : ''}`} style={{ background: TONES[p] ?? FALLBACK[hash % FALLBACK.length] }} title={p}>
      {p.replace(/[^a-z0-9]/gi, '')[0] ?? '?'}
    </span>
  );
}
